# Packer worker AMI

Bake a custom AMI with poppler + paddleocr preinstalled so EC2 boot drops
from 10–15 min to ~90 s.

## One-time bake

```bash
cd infra/packer
packer init .
packer build -var "region=ap-south-1" worker.pkr.hcl
```

The output AMI ID prints at the end:

```
==> Builds finished. The artifacts of successful builds are:
--> claim-platform-worker.amazon-ebs.ubuntu: AMIs were created:
ap-south-1: ami-0abc123...
```

## Use the AMI

Pass the AMI ID into Terraform:

```bash
terraform apply -var "ami_id=ami-0abc123..." \
                -var "fleet_size=2" \
                -var "deployment_id=cynergy-prod"
```

Or set it as the default in `infra/terraform/main.tf` (variable `ami_id`).

## Re-bake when

- Paddle / poppler / Python releases break the pinned wheels.
- The worker bundle starts requiring system libraries beyond what the AMI
  currently has.
