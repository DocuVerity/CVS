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

variable "allowed_bedrock_model_arns" {
  type        = list(string)
  description = "Foundation-model ARNs the worker role may invoke. Least-privilege — extend when a new model is required."
  default = [
    "arn:aws:bedrock:*::foundation-model/global.anthropic.claude-opus-4-7",
    "arn:aws:bedrock:*::foundation-model/global.anthropic.claude-opus-4-7:*",
    "arn:aws:bedrock:*::foundation-model/global.anthropic.claude-sonnet-4-5-*",
    "arn:aws:bedrock:*::foundation-model/anthropic.claude-3-5-sonnet-*",
    "arn:aws:bedrock:*::foundation-model/anthropic.claude-3-sonnet-*",
  ]
}

variable "vpc_id" {
  type        = string
  description = "VPC to launch workers into. If empty, the module creates a dedicated VPC + private subnet + NAT gateway."
  default     = ""
}

variable "private_subnet_ids" {
  type        = list(string)
  description = "Existing private subnet IDs for the worker fleet. If empty, a subnet is created inside the module-managed VPC."
  default     = []
}

variable "vpc_cidr" {
  type        = string
  description = "CIDR for the module-managed VPC (used only when vpc_id is empty)."
  default     = "10.60.0.0/16"
}

variable "public_subnet_cidr" {
  type        = string
  description = "CIDR for the module-managed public subnet hosting the NAT gateway."
  default     = "10.60.1.0/24"
}

variable "private_subnet_cidr" {
  type        = string
  description = "CIDR for the module-managed private subnet hosting workers."
  default     = "10.60.2.0/24"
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

resource "aws_s3_bucket_server_side_encryption_configuration" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_versioning" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id
  versioning_configuration {
    status = "Enabled"
  }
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
    # Scoped to the specific foundation models the workers actually invoke.
    # Add new model ARNs here (and to allowed_bedrock_model_arns) instead of
    # broadening back to "*".
    resources = var.allowed_bedrock_model_arns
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

# ── Networking ──────────────────────────────────────────────────────────────
# When the caller does not supply an existing VPC + private subnets the module
# creates its own VPC with a public subnet (for the NAT gateway) and a private
# subnet for the workers. Workers get no public IP; egress goes via NAT.
locals {
  manage_vpc          = var.vpc_id == ""
  effective_vpc_id    = local.manage_vpc ? aws_vpc.this[0].id : var.vpc_id
  effective_subnets   = length(var.private_subnet_ids) > 0 ? var.private_subnet_ids : (local.manage_vpc ? [aws_subnet.private[0].id] : [])
}

resource "aws_vpc" "this" {
  count                = local.manage_vpc ? 1 : 0
  cidr_block           = var.vpc_cidr
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = { Name = "claim-platform-${var.deployment_id}-vpc", deployment = var.deployment_id }
}

resource "aws_internet_gateway" "this" {
  count  = local.manage_vpc ? 1 : 0
  vpc_id = aws_vpc.this[0].id
  tags   = { Name = "claim-platform-${var.deployment_id}-igw", deployment = var.deployment_id }
}

resource "aws_subnet" "public" {
  count                   = local.manage_vpc ? 1 : 0
  vpc_id                  = aws_vpc.this[0].id
  cidr_block              = var.public_subnet_cidr
  map_public_ip_on_launch = true
  tags                    = { Name = "claim-platform-${var.deployment_id}-public", deployment = var.deployment_id }
}

resource "aws_subnet" "private" {
  count                   = local.manage_vpc ? 1 : 0
  vpc_id                  = aws_vpc.this[0].id
  cidr_block              = var.private_subnet_cidr
  map_public_ip_on_launch = false
  tags                    = { Name = "claim-platform-${var.deployment_id}-private", deployment = var.deployment_id }
}

resource "aws_eip" "nat" {
  count      = local.manage_vpc ? 1 : 0
  domain     = "vpc"
  depends_on = [aws_internet_gateway.this]
  tags       = { deployment = var.deployment_id }
}

resource "aws_nat_gateway" "this" {
  count         = local.manage_vpc ? 1 : 0
  allocation_id = aws_eip.nat[0].id
  subnet_id     = aws_subnet.public[0].id
  tags          = { Name = "claim-platform-${var.deployment_id}-nat", deployment = var.deployment_id }
  depends_on    = [aws_internet_gateway.this]
}

resource "aws_route_table" "public" {
  count  = local.manage_vpc ? 1 : 0
  vpc_id = aws_vpc.this[0].id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.this[0].id
  }
  tags = { deployment = var.deployment_id }
}

resource "aws_route_table_association" "public" {
  count          = local.manage_vpc ? 1 : 0
  subnet_id      = aws_subnet.public[0].id
  route_table_id = aws_route_table.public[0].id
}

resource "aws_route_table" "private" {
  count  = local.manage_vpc ? 1 : 0
  vpc_id = aws_vpc.this[0].id
  route {
    cidr_block     = "0.0.0.0/0"
    nat_gateway_id = aws_nat_gateway.this[0].id
  }
  tags = { deployment = var.deployment_id }
}

resource "aws_route_table_association" "private" {
  count          = local.manage_vpc ? 1 : 0
  subnet_id      = aws_subnet.private[0].id
  route_table_id = aws_route_table.private[0].id
}

# ── Security group ───────────────────────────────────────────────────────────
resource "aws_security_group" "worker" {
  name        = "claim-platform-${var.deployment_id}-worker"
  description = "Worker fleet — egress only; no inbound. SSM tunnels through AWS."
  vpc_id      = local.effective_vpc_id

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
  count                       = var.fleet_size
  ami                         = var.ami_id
  instance_type               = var.instance_type
  iam_instance_profile        = aws_iam_instance_profile.worker.name
  key_name                    = var.key_name == "" ? null : var.key_name
  vpc_security_group_ids      = [aws_security_group.worker.id]
  # Workers live in a private subnet; egress is via NAT gateway; ingress via
  # SSM (no public IP required).
  subnet_id                   = element(local.effective_subnets, count.index % max(length(local.effective_subnets), 1))
  associate_public_ip_address = false
  user_data                   = local.user_data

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
output "instance_private_ips" {
  value = aws_instance.worker[*].private_ip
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
