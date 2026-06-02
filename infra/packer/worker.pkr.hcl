/**
 * Packer config for the claim-platform worker AMI.
 *
 * Bake:
 *   packer init  infra/packer
 *   packer build -var "region=ap-south-1" infra/packer/worker.pkr.hcl
 *
 * Output: a custom AMI tagged claim-platform-worker-<timestamp> with poppler,
 * paddleocr, and all python deps preinstalled. EC2 boot drops from 10–15 min
 * (cold install) to ~90 s.
 *
 * Once you have the AMI ID, set Terraform's var.ami_id to it before the next
 * `terraform apply`.
 */

packer {
  required_plugins {
    amazon = {
      source  = "github.com/hashicorp/amazon"
      version = "~> 1.3"
    }
  }
}

variable "region" {
  type    = string
  default = "ap-south-1"
}

variable "instance_type" {
  type    = string
  default = "t3.medium"
}

source "amazon-ebs" "ubuntu" {
  region        = var.region
  ami_name      = "claim-platform-worker-{{timestamp}}"
  instance_type = var.instance_type
  ssh_username  = "ubuntu"

  source_ami_filter {
    filters = {
      name                = "ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*"
      root-device-type    = "ebs"
      virtualization-type = "hvm"
    }
    most_recent = true
    owners      = ["099720109477"] # Canonical
  }

  tags = {
    Name = "claim-platform-worker"
    bakedBy = "packer"
  }
}

build {
  name    = "claim-platform-worker"
  sources = ["source.amazon-ebs.ubuntu"]

  provisioner "shell" {
    inline = [
      "set -euxo pipefail",
      "cloud-init status --wait",
      "sudo apt-get update -y",
      "sudo apt-get install -y --no-install-recommends poppler-utils python3.11 python3.11-venv python3-pip unzip awscli ca-certificates",
      "sudo mkdir -p /opt/claim-worker/code",
      "sudo python3.11 -m venv /opt/claim-worker/venv",
      "sudo /opt/claim-worker/venv/bin/pip install --upgrade pip",
      # Pre-install paddle + paddleocr so cold-start time is short.
      # Pin the wheel so future stock-Ubuntu updates don't break us.
      "sudo /opt/claim-worker/venv/bin/pip install paddlepaddle==2.6.1 paddleocr==2.7.0.3 boto3 botocore requests pdf2image pillow"
    ]
  }
}
