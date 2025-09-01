# Trigger.dev DigitalOcean Marketplace

🚀 **1-Click Deployment** of Trigger.dev on DigitalOcean - Complete self-hosted solution on a single droplet.

## Quick Start

```bash
# Deploy to DigitalOcean
export DIGITALOCEAN_TOKEN="your_token_here"
./deploy-digitalocean.sh

# Local testing (recommended for development)
cd local-testing
./test-deployment-in-container.sh --host-docker
```

**After deployment (8-12 minutes):**
- 📱 Webapp: `http://YOUR_DROPLET_IP:3000`
- ⚙️ Supervisor: `http://YOUR_DROPLET_IP:8020`

## Architecture

Single-droplet deployment with all services containerized:
- **Webapp** + **Supervisor** (Trigger.dev core)
- **PostgreSQL**, **Redis**, **ClickHouse** (databases)
- **Registry**, **MinIO**, **Electric** (supporting services)

**Default**: c-4 droplet (4 vCPU, 8GB RAM, ~$48/month)

## Local Testing

Test deployment without DigitalOcean costs:
```bash
cd local-testing
./test-deployment-in-container.sh --host-docker  # Your main test script
```

See `local-testing/README.md` for detailed testing options.

## Local Development

Run services directly with Docker Compose for development:
```bash
# Copy template files to active configuration
cp droplet/webapp/.env.template droplet/webapp/.env
cp droplet/worker/.env.template droplet/worker/.env

# Start services
cd droplet/webapp && docker compose up -d
cd droplet/worker && docker compose up -d
```

**Note**: Local testing (above) tests the cloud-init deployment process. Local development runs services directly for development purposes.

## Configuration

All secrets auto-generated. Override defaults:
```bash
export DROPLET_SIZE="c-8"      # Higher performance
export DROPLET_REGION="sfo3"   # Different region
```

## Repository Structure

- `deploy-digitalocean.sh` - DigitalOcean deployment
- `droplet/cloud-init.yaml` - Droplet initialization
- `scripts/setup-trigger.sh` - Main deployment script  
- `droplet/webapp/` + `droplet/worker/` - Service definitions
- `local-testing/` - Local testing environment

Built on official [Trigger.dev hosting files](https://github.com/triggerdotdev/trigger.dev/tree/main/hosting) with single-droplet optimizations.