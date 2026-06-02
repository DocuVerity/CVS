/**
 * claim-platform self-hosted fleet — declarative AWS infrastructure.
 *
 * Apply:
 *   terraform init -backend-config="bucket=<state-bucket>" -backend-config="key=<deployment-id>/terraform.tfstate"
 *   terraform apply -auto-approve \
 *       -var "fleet_size=2" \
 *       -var "instance_type=t3.medium" \
 *       -var "region=ap-south-1" \
 *       -var "deployment_id=cynergy-prod"
 *
 * Outputs feed back into Node which then runs SSM PullAndStartWorker.
 *
 * Destroy:
 *   terraform destroy -auto-approve   (called by the "Decommission fleet" button)
 */

terraform {
  required_version = ">= 1.5"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  # Backend is configured at init time via -backend-config so each deployment
  # can have its own state file under a shared bucket.
  backend "s3" {}
}

provider "aws" {
  region = var.region
}

# ── Variables ────────────────────────────────────────────────────────────────
variable "region" {
  type    = string
  default = "ap-south-1"
}

variable "deployment_id" {
  type        = string
  description = "Unique tag for this fleet (one fleet per deployment)."
}

variable "fleet_size" {
  type    = number
  default = 1
}

variable "instance_type" {
  type    = string
  default = "t3.medium"
}

variable "ami_id" {
  type        = string
  description = "AMI to use. Stock Ubuntu 22.04 by default; Phase 6 swaps in a Packer-baked AMI."
  default     = "ami-053b12d3152c0cc71" # Canonical Ubuntu 22.04 LTS in ap-south-1 (replace per region)
}

variable "key_name" {
  type        = string
  description = "Optional EC2 key pair for break-glass SSH; SSM is the primary path so this can be empty."
  default     = ""
}

# ── SQS queues ───────────────────────────────────────────────────────────────
resource "aws_sqs_queue" "jobs" {
  name                       = "claim-platform-${var.deployment_id}-jobs"
  visibility_timeout_seconds = 600
  message_retention_seconds  = 86400
  tags = { deployment = var.deployment_id, role = "jobs" }
}

resource "aws_sqs_queue" "results" {
  name                       = "claim-platform-${var.deployment_id}-results"
  visibility_timeout_seconds = 60
  message_retention_seconds  = 86400
  tags = { deployment = var.deployment_id, role = "results" }
}

# ── S3 artifacts bucket (worker bundles) ─────────────────────────────────────
resource "aws_s3_bucket" "artifacts" {
  bucket = "claim-platform-${var.deployment_id}-artifacts"
  tags   = { deployment = var.deployment_id }
}

resource "aws_s3_bucket_public_access_block" "artifacts" {
  bucket                  = aws_s3_bucket.artifacts.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ── IAM role / instance profile ──────────────────────────────────────────────
data "aws_iam_policy_document" "assume_role" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "worker" {
  name               = "claim-platform-${var.deployment_id}-worker"
  assume_role_policy = data.aws_iam_policy_document.assume_role.json
  tags               = { deployment = var.deployment_id }
}

# Attach AWS-managed policy for SSM — least-privilege agent registration + heartbeat.
resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.worker.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

# Inline policy: SQS RW on own queues, Bedrock invoke, S3 read/write artifacts.
data "aws_iam_policy_document" "worker" {
  statement {
    sid    = "SQSOwnQueues"
    effect = "Allow"
    actions = [
      "sqs:ReceiveMessage", "sqs:SendMessage", "sqs:DeleteMessage",
      "sqs:GetQueueAttributes", "sqs:ChangeMessageVisibility"
    ]
    resources = [aws_sqs_queue.jobs.arn, aws_sqs_queue.results.arn]
  }
  statement {
    sid       = "BedrockInvoke"
    effect    = "Allow"
    actions   = ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"]
    resources = ["*"]
  }
  statement {
    sid    = "S3Artifacts"
    effect = "Allow"
    actions = [
      "s3:GetObject", "s3:PutObject", "s3:ListBucket"
    ]
    resources = [
      aws_s3_bucket.artifacts.arn,
      "${aws_s3_bucket.artifacts.arn}/*"
    ]
  }
}

resource "aws_iam_role_policy" "worker" {
  name   = "worker-inline"
  role   = aws_iam_role.worker.id
  policy = data.aws_iam_policy_document.worker.json
}

resource "aws_iam_instance_profile" "worker" {
  name = "claim-platform-${var.deployment_id}-worker"
  role = aws_iam_role.worker.name
}

# ── Security group ───────────────────────────────────────────────────────────
resource "aws_security_group" "worker" {
  name        = "claim-platform-${var.deployment_id}-worker"
  description = "Worker fleet — egress only; no inbound. SSM tunnels through AWS."

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  tags = { deployment = var.deployment_id }
}

# ── EC2 instances ────────────────────────────────────────────────────────────
locals {
  user_data = templatefile("${path.module}/user-data.sh.tpl", {
    deployment_id    = var.deployment_id
    region           = var.region
    artifacts_bucket = aws_s3_bucket.artifacts.id
    jobs_queue_url   = aws_sqs_queue.jobs.id
    results_queue_url = aws_sqs_queue.results.id
  })
}

resource "aws_instance" "worker" {
  count                = var.fleet_size
  ami                  = var.ami_id
  instance_type        = var.instance_type
  iam_instance_profile = aws_iam_instance_profile.worker.name
  key_name             = var.key_name == "" ? null : var.key_name
  vpc_security_group_ids = [aws_security_group.worker.id]
  user_data            = local.user_data

  tags = {
    Name        = "claim-platform-${var.deployment_id}-worker-${count.index}"
    deployment  = var.deployment_id
    role        = "worker"
  }
}

# ── Outputs ──────────────────────────────────────────────────────────────────
output "instance_ids" {
  value = aws_instance.worker[*].id
}
output "instance_public_ips" {
  value = aws_instance.worker[*].public_ip
}
output "jobs_queue_url" {
  value = aws_sqs_queue.jobs.id
}
output "results_queue_url" {
  value = aws_sqs_queue.results.id
}
output "artifacts_bucket" {
  value = aws_s3_bucket.artifacts.id
}
output "worker_role_arn" {
  value = aws_iam_role.worker.arn
}
