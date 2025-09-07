import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../config';
import { secretsManager } from '../utils/secrets';
import { createVpcNetwork } from '../components/networking/vpc';
import { createDockerProxyDroplet } from '../components/droplet/docker-proxy';
import { createPostgresDatabase } from '../components/app-platform/postgres';
import { createRedisDatabase } from '../components/app-platform/redis';
import { createRedisContainerService } from '../components/app-platform/redis-container';
import { createWebappService } from '../components/app-platform/webapp';
import { createMinioServices } from '../components/app-platform/minio';
import { createSupervisorService } from '../components/app-platform/supervisor';
import { createClickHouseService } from '../components/app-platform/clickhouse';
import { createElectricService } from '../components/app-platform/electric';
import { createRegistryService } from '../components/app-platform/registry';
import { createOutputs, DeploymentOutputs } from '../utils/outputs';

export class QuickStartStack {
  public app: digitalocean.App;
  public outputs: Record<string, pulumi.Output<any>>;
  private name: string;

  constructor() {
    const deploymentConfig = config.get('deployment');
    this.name = deploymentConfig.name;

    // Create networking infrastructure
    const vpc = createVpcNetwork(this.name);
    
    // Generate secrets (use env vars if provided, otherwise auto-generate)
    const securityConfig = config.get('security');
    const sessionSecret = secretsManager.getOrGenerate('session', securityConfig.sessionSecret, 64);
    const magicLinkSecret = secretsManager.getOrGenerate('magic-link', securityConfig.magicLinkSecret, 64);
    const encryptionKey = secretsManager.getOrGenerate('encryption', securityConfig.encryptionKey, 64);
    const managedWorkerSecret = secretsManager.getOrGenerate('managed-worker', securityConfig.managedWorkerSecret, 64);
    
    // Create Droplet for docker-proxy only (supervisor moved to App Platform)
    const dockerProxy = createDockerProxyDroplet(this.name, vpc.getVpcId());
    
    // Create databases
    const postgres = createPostgresDatabase(this.name);
    const redis = createRedisDatabase(this.name);
    
    // Create Redis container (real Redis instead of Valkey)
    const redis1 = createRedisContainerService(this.name);
    
    // Create MinIO for object storage (optional in quick-start)
    const { minio } = createMinioServices(this.name);
    
    // Create ClickHouse for analytics (always enabled)
    const clickhouse = createClickHouseService(this.name);
    
    // Create Registry for Docker images (required for supervisor workflow)
    const registry = createRegistryService(this.name);
    
    // Create Electric for real-time sync
    const electric = createElectricService(this.name, postgres.getConnectionString());
    
    // Generate webapp API URL for supervisor reference
    const webappApiUrl = deploymentConfig.domain 
      ? pulumi.Output.create(`https://${deploymentConfig.domain}/api`)
      : pulumi.interpolate`https://${this.name}.ondigitalocean.app/api`;
    
    // Create supervisor service (moved to App Platform for better resource management)
    const dockerProxyUrl = pulumi.interpolate`tcp://${dockerProxy.getPrivateIpAddress()}:2375`;
    const supervisor = createSupervisorService(this.name, dockerProxyUrl, managedWorkerSecret, webappApiUrl);
    
    // Create webapp service
    const webappService = createWebappService(this.name, {
      databaseUrl: postgres.getConnectionString(),
      redisUrl: redis1.getConnectionString(),
      dockerProxyUrl: pulumi.interpolate`tcp://${dockerProxy.getPrivateIpAddress()}:2375`,
      supervisorUrl: supervisor.getServiceUrl(),
      minioUrl: minio.getApiUrl(),
      clickhouseUrl: clickhouse.getDirectUrl(),
      registryUrl: registry.getRegistryUrl(),
      electricUrl: electric.getServiceUrl(),
      secrets: {
        sessionSecret,
        magicLinkSecret,
        encryptionKey,
        managedWorkerSecret,
      },
    }, redis1); // Pass redis1 container service for direct access to host/port

    // Create the DigitalOcean App Platform application
    this.app = new digitalocean.App(`${this.name}-app`, {
      spec: {
        name: `${this.name}`,
        region: config.get('digitalocean').region,
        services: [
          webappService.getServiceSpec(),
          supervisor.getServiceSpec(),
          redis1.getServiceSpec(),
          minio.getServiceSpec(),
          electric.getServiceSpec(),
          clickhouse.getServiceSpec(),
          registry.getServiceSpec(),
        ],
        databases: [
          postgres.createAppPlatformDbSpec(),
          redis.createAppPlatformDbSpec(),
        ].filter(Boolean) as digitalocean.types.input.AppSpecDatabase[],
        domains: deploymentConfig.domain ? [deploymentConfig.domain] : undefined,
        ingress: {
          rules: [
            // Route MinIO Console to /minio-console path (most specific first)
            {
              match: {
                path: {
                  prefix: '/minio-console',
                },
              },
              component: {
                name: `${this.name}-minio`,
                preservePathPrefix: false, // Strip /minio-console prefix when forwarding
                rewrite: '/minio/ui/', // Rewrite to MinIO console path
              },
            },
            // Route Supervisor API to /supervisor path  
            {
              match: {
                path: {
                  prefix: '/supervisor',
                },
              },
              component: {
                name: `${this.name}-supervisor`,
                preservePathPrefix: false, // Strip /supervisor prefix when forwarding
              },
            },
            // Route ClickHouse to /clickhouse path (always present)
            {
              match: {
                path: {
                  prefix: '/clickhouse',
                },
              },
              component: {
                name: `${this.name}-clickhouse`,
                preservePathPrefix: false, // Strip /clickhouse prefix when forwarding
              },
            },
            // Route Electric to /electric path
            {
              match: {
                path: {
                  prefix: '/electric',
                },
              },
              component: {
                name: `${this.name}-electric`,
                preservePathPrefix: false, // Strip /electric prefix when forwarding
              },
            },
            // Route Registry to /registry path (always present)
            {
              match: {
                path: {
                  prefix: '/registry',
                },
              },
              component: {
                name: `${this.name}-registry`,
                preservePathPrefix: false, // Strip /registry prefix when forwarding
              },
            },
            // Route Redis to /redis path (prevents "/" conflict)
            {
              match: {
                path: {
                  prefix: '/redis',
                },
              },
              component: {
                name: `${this.name}-redis1`,
                preservePathPrefix: false, // Strip /redis prefix when forwarding
              },
            },
            // Route MinIO object storage API to /minio path (less specific, after /minio-console)
            {
              match: {
                path: {
                  prefix: '/minio',
                },
              },
              component: {
                name: `${this.name}-minio`,
                preservePathPrefix: false, // Strip /minio prefix when forwarding
              },
            },
            // Note: "/" route handled automatically by DigitalOcean for webapp service
          ],
        },
      },
    });

    // Create outputs
    const deploymentOutputs: DeploymentOutputs = {
      appUrl: this.getAppUrl(),
      apiUrl: this.getApiUrl(),
      dropletIp: dockerProxy.getIpAddress(),
      databaseHost: postgres.getHost(),
      redisHost: redis1.getHost(),
      secrets: {
        sessionSecret,
        magicLinkSecret,
        encryptionKey,
        managedWorkerSecret,
      },
      endpoints: {
        webapp: this.getAppUrl(),
        supervisor: supervisor.getServiceUrl(),
        minio: minio.getApiUrl(),
        electric: electric.getServiceUrl(),
        clickhouse: pulumi.interpolate`${this.getAppUrl()}/clickhouse`,
        registry: registry.getRegistryUrl(),
      },
    };

    this.outputs = createOutputs(deploymentOutputs);
  }

  private getAppUrl(): pulumi.Output<string> {
    const deploymentConfig = config.get('deployment');
    if (deploymentConfig.domain) {
      return pulumi.Output.create(`https://${deploymentConfig.domain}`);
    }
    return pulumi.interpolate`https://${this.app.liveUrl}`;
  }

  private getApiUrl(): pulumi.Output<string> {
    return pulumi.interpolate`${this.getAppUrl()}/api`;
  }

  public getApp(): digitalocean.App {
    return this.app;
  }

  public getOutputs(): Record<string, pulumi.Output<any>> {
    return this.outputs;
  }

  public getDeploymentInfo(): pulumi.Output<string> {
    
    return pulumi.all([
      this.getAppUrl(),
      this.getApiUrl(),
      this.outputs.supervisorUrl,
      this.outputs.minioUrl,
      this.outputs.dropletIp,
      this.outputs.databaseHost,
    ]).apply(([appUrl, apiUrl, supervisorUrl, minioUrl, dropletIp, dbHost]) => {
      return `
╭─────────────────────────────────────────────────────────────╮
│                    Trigger.dev Quick Start                     │
│                    Deployment Complete!                        │
╰─────────────────────────────────────────────────────────────╯

🌐 Service URLs:
🚀 Webapp:     ${appUrl}
🔗 API:        ${apiUrl}
⚡ Supervisor: ${supervisorUrl}
${minioUrl ? `📦 MinIO:      ${minioUrl}` : ''}

🔧 Infrastructure:
🐳 Docker Proxy: ${dropletIp}
🗄️  Database:    ${dbHost}

📋 Service Paths:
• Main App:       ${appUrl}
• API Docs:       ${apiUrl}/docs (if available)
• Supervisor:     ${appUrl}/supervisor
• MinIO Console:  ${appUrl}/minio-console
• MinIO API:      ${appUrl}/minio
• Electric:       ${appUrl}/electric
• ClickHouse:     ${appUrl}/clickhouse
• Registry:       ${appUrl}/registry

📝 Note: Using DigitalOcean's default domain
   To use a custom domain, add APP_DOMAIN to your .env

📖 Next Steps:
1. Wait 2-3 minutes for services to fully start
2. Visit your application at: ${appUrl}
3. Complete the setup wizard
4. Create your first trigger

🔧 Management:
- SSH to docker proxy: ssh root@${dropletIp}
- View logs: pulumi logs --follow
- Update deployment: pulumi up
- Check service health at the URLs above

💡 Need help? Check the documentation or visit https://trigger.dev
      `.trim();
    });
  }
}

export function createQuickStartStack(): QuickStartStack {
  return new QuickStartStack();
}