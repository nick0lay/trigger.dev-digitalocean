import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../../config';
import { createDropletFirewall } from '../networking/firewall';

export class DockerProxyDroplet {
  public droplet: digitalocean.Droplet;
  public ipAddress: pulumi.Output<string>;
  public privateIpAddress: pulumi.Output<string>;

  constructor(name: string, vpcId: pulumi.Output<string>) {
    const dropletConfig = config.get('droplet');
    
    // Create user data script for initializing the droplet
    const userData = this.generateUserData();

    // Create the droplet (SSH keys can be added later)
    this.droplet = new digitalocean.Droplet(`${name}-docker-proxy`, {
      name: `${name}-docker-proxy`,
      region: config.get('digitalocean').region,
      size: dropletConfig.size,
      image: 'docker-20-04', // Ubuntu 20.04 with Docker pre-installed
      monitoring: dropletConfig.monitoring ?? true,
      vpcUuid: vpcId,
      sshKeys: dropletConfig.sshKeyIds || undefined,
      userData: userData,
      tags: [`${name}-docker-proxy`, 'trigger-dev', 'docker-proxy'],
    });

    this.ipAddress = this.droplet.ipv4Address;
    this.privateIpAddress = this.droplet.ipv4AddressPrivate;

    // Create firewall for the droplet
    createDropletFirewall(name, this.droplet.id);
  }


  private generateUserData(): string {
    return `#!/bin/bash
set -e

# Update system
apt-get update
apt-get upgrade -y

# Install required packages
apt-get install -y curl wget git htop net-tools

# Configure Docker
cat > /etc/docker/daemon.json <<EOF
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  },
  "storage-driver": "overlay2"
}
EOF

systemctl restart docker

# Create docker network for services
docker network create trigger-net

# Start Docker Socket Proxy
docker run -d \\
  --name docker-proxy \\
  --restart=always \\
  --network trigger-net \\
  --network-alias docker-proxy \\
  -p 2375:2375 \\
  -v /var/run/docker.sock:/var/run/docker.sock:ro \\
  -e CONTAINERS=1 \\
  -e IMAGES=1 \\
  -e INFO=1 \\
  -e NETWORKS=1 \\
  -e VOLUMES=1 \\
  -e POST=1 \\
  tecnativa/docker-socket-proxy:latest

# Wait for docker-proxy to be ready
sleep 10

# Setup monitoring
docker run -d \\
  --name node-exporter \\
  --restart=always \\
  --network trigger-net \\
  -p 9100:9100 \\
  -v /proc:/host/proc:ro \\
  -v /sys:/host/sys:ro \\
  -v /:/rootfs:ro \\
  prom/node-exporter:latest \\
  --path.procfs=/host/proc \\
  --path.sysfs=/host/sys \\
  --collector.filesystem.mount-points-exclude='^/(sys|proc|dev|host|etc)($|/)'

# Configure firewall
ufw --force enable
ufw allow 22/tcp
ufw allow 2375/tcp
ufw allow 9100/tcp

# Create health check script
cat > /usr/local/bin/health-check.sh <<'SCRIPT'
#!/bin/bash
docker ps | grep -q docker-proxy
SCRIPT
chmod +x /usr/local/bin/health-check.sh

# Setup log rotation
cat > /etc/logrotate.d/docker-containers <<EOF
/var/lib/docker/containers/*/*.log {
  daily
  rotate 7
  compress
  delaycompress
  missingok
  notifempty
  create 0640 root root
}
EOF

echo "Docker proxy and supervisor setup complete"
`;
  }

  public getIpAddress(): pulumi.Output<string> {
    return this.ipAddress;
  }

  public getPrivateIpAddress(): pulumi.Output<string> {
    return this.privateIpAddress;
  }

  public getDropletId(): pulumi.Output<string> {
    return this.droplet.id;
  }

  public getConnectionInfo(): pulumi.Output<string> {
    return pulumi.interpolate`
Docker Proxy Droplet Connection Info:
=====================================
Public IP: ${this.ipAddress}
Private IP: ${this.privateIpAddress}
Docker Proxy: tcp://${this.privateIpAddress}:2375

SSH Access: ssh root@${this.ipAddress}

Note: Supervisor service now runs on App Platform for better resource management
`;
  }
}

export function createDockerProxyDroplet(name: string, vpcId: pulumi.Output<string>): DockerProxyDroplet {
  return new DockerProxyDroplet(name, vpcId);
}