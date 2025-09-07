import * as pulumi from '@pulumi/pulumi';

export interface DeploymentOutputs {
  appUrl: pulumi.Output<string>;
  apiUrl: pulumi.Output<string>;
  dropletIp: pulumi.Output<string>;
  databaseHost?: pulumi.Output<string>;
  redisHost?: pulumi.Output<string>;
  spacesEndpoint?: pulumi.Output<string>;
  registryUrl?: pulumi.Output<string>;
  secrets?: {
    sessionSecret: pulumi.Output<string>;
    magicLinkSecret: pulumi.Output<string>;
    encryptionKey: pulumi.Output<string>;
    managedWorkerSecret: pulumi.Output<string>;
  };
  endpoints: {
    webapp: pulumi.Output<string>;
    supervisor: pulumi.Output<string>;
    registry?: pulumi.Output<string>;
    minio?: pulumi.Output<string>;
    electric?: pulumi.Output<string>;
    clickhouse?: pulumi.Output<string>;
  };
}

export class OutputManager {
  private outputs: Map<string, pulumi.Output<any>> = new Map();

  register(key: string, value: pulumi.Output<any>): void {
    this.outputs.set(key, value);
  }

  get<T>(key: string): pulumi.Output<T> | undefined {
    const output = this.outputs.get(key);
    return output as pulumi.Output<T> | undefined;
  }

  exportAll(): Record<string, pulumi.Output<any>> {
    const result: Record<string, pulumi.Output<any>> = {};
    this.outputs.forEach((value, key) => {
      result[key] = value;
    });
    return result;
  }

  formatDeploymentInfo(): pulumi.Output<string> {
    return pulumi.all([
      this.outputs.get('appUrl'),
      this.outputs.get('dropletIp'),
      this.outputs.get('databaseHost'),
    ]).apply(([appUrl, dropletIp, dbHost]) => {
      return `
Deployment Information:
=======================
Application URL: ${appUrl}
Docker Proxy IP: ${dropletIp}
Database Host: ${dbHost}

To access the application, visit: ${appUrl}
      `;
    });
  }

  generateEnvFile(): pulumi.Output<string> {
    return pulumi.all([
      this.outputs.get('appUrl'),
      this.outputs.get('databaseUrl'),
      this.outputs.get('redisUrl'),
      this.outputs.get('sessionSecret'),
      this.outputs.get('magicLinkSecret'),
      this.outputs.get('encryptionKey'),
      this.outputs.get('managedWorkerSecret'),
    ]).apply(([appUrl, dbUrl, redisUrl, session, magic, encryption, worker]) => {
      return `
# Generated Environment Variables
APP_ORIGIN=${appUrl}
LOGIN_ORIGIN=${appUrl}
API_ORIGIN=${appUrl}
DATABASE_URL=${dbUrl}
REDIS_URL=${redisUrl}
SESSION_SECRET=${session}
MAGIC_LINK_SECRET=${magic}
ENCRYPTION_KEY=${encryption}
MANAGED_WORKER_SECRET=${worker}
      `;
    });
  }
}

export const outputManager = new OutputManager();

export function createOutputs(deploymentOutputs: DeploymentOutputs): Record<string, pulumi.Output<any>> {
  const outputs: Record<string, pulumi.Output<any>> = {
    // Main service URLs
    appUrl: deploymentOutputs.appUrl,
    apiUrl: deploymentOutputs.apiUrl,
    supervisorUrl: deploymentOutputs.endpoints.supervisor,
    deploymentInfo: outputManager.formatDeploymentInfo(),
    
    // Infrastructure 
    dropletIp: deploymentOutputs.dropletIp,
    
    // Service-specific paths (routed through main app)
    supervisorPath: pulumi.interpolate`${deploymentOutputs.appUrl}/supervisor`,
    minioConsolePath: pulumi.interpolate`${deploymentOutputs.appUrl}/minio-console`,
    apiDocsPath: pulumi.interpolate`${deploymentOutputs.apiUrl}/docs`,
  };

  // Add optional outputs only if they exist
  if (deploymentOutputs.databaseHost) outputs.databaseHost = deploymentOutputs.databaseHost;
  if (deploymentOutputs.redisHost) outputs.redisHost = deploymentOutputs.redisHost;
  if (deploymentOutputs.spacesEndpoint) outputs.spacesEndpoint = deploymentOutputs.spacesEndpoint;
  if (deploymentOutputs.registryUrl) outputs.registryUrl = deploymentOutputs.registryUrl;
  if (deploymentOutputs.endpoints.registry) outputs.registryUrl = deploymentOutputs.endpoints.registry;
  if (deploymentOutputs.endpoints.minio) {
    outputs.minioUrl = deploymentOutputs.endpoints.minio;
    outputs.minioPath = pulumi.interpolate`${deploymentOutputs.appUrl}/minio`;
  }
  if (deploymentOutputs.endpoints.electric) outputs.electricUrl = deploymentOutputs.endpoints.electric;
  if (deploymentOutputs.endpoints.clickhouse) outputs.clickhouseUrl = deploymentOutputs.endpoints.clickhouse;
  if (deploymentOutputs.secrets) {
    outputs.sessionSecret = deploymentOutputs.secrets.sessionSecret;
    outputs.magicLinkSecret = deploymentOutputs.secrets.magicLinkSecret;
    outputs.encryptionKey = deploymentOutputs.secrets.encryptionKey;
    outputs.managedWorkerSecret = deploymentOutputs.secrets.managedWorkerSecret;
  }

  return outputs;
}