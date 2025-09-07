import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../../config';
import { generateMinioPassword } from '../../utils/secrets';

// Service configuration interfaces
export interface MinioServiceArgs {
  rootUser: string;
  rootPassword: pulumi.Output<string>;
  apiUrl: pulumi.Output<string>;
  consoleUrl: pulumi.Output<string>;
  instanceSize?: string;
  debug?: boolean;
}

export class MinioService {
  public service: digitalocean.types.input.AppSpecService;
  public apiUrl: pulumi.Output<string>;
  public consoleUrl: pulumi.Output<string>;

  constructor(name: string, args: MinioServiceArgs) {
    this.apiUrl = args.apiUrl;
    this.consoleUrl = args.consoleUrl;

    const envVars: digitalocean.types.input.AppSpecServiceEnv[] = [
      { key: 'MINIO_ROOT_USER', value: args.rootUser },
      { key: 'MINIO_ROOT_PASSWORD', value: args.rootPassword, type: 'SECRET' },
      { key: 'MINIO_DEFAULT_BUCKETS', value: 'packets' },
      { key: 'MINIO_BROWSER', value: 'on' },
    ];

    this.service = {
      name: `${name}-minio`,
      image: {
        registryType: 'DOCKER_HUB',
        registry: 'bitnami',
        repository: 'minio',
        tag: 'latest',
      },
      instanceSizeSlug: args.instanceSize || 'basic-xs',
      instanceCount: 1,
      httpPort: 9000,
      envs: envVars,
      healthCheck: {
        httpPath: '/minio/health/live',
        initialDelaySeconds: 10,
        periodSeconds: 5,
        timeoutSeconds: 10,
        successThreshold: 1,
        failureThreshold: 5,
        port: 9000,
      },
    };
  }

  public getServiceSpec(): digitalocean.types.input.AppSpecService {
    return this.service;
  }

  public getApiUrl(): pulumi.Output<string> {
    return this.apiUrl;
  }

  public getConsoleUrl(): pulumi.Output<string> {
    return this.consoleUrl;
  }
}


// Helper functions for generating MinIO configuration
function generateMinioCredentials(name: string) {
  return {
    username: 'admin',
    password: generateMinioPassword(`${name}-minio-root`),
  };
}

function generateMinioUrls(name: string) {
  const deploymentConfig = config.get('deployment');
  
  const apiUrl = deploymentConfig.domain 
    ? pulumi.Output.create(`https://minio.${deploymentConfig.domain}`)
    : pulumi.interpolate`https://${name}-minio.ondigitalocean.app`;

  // Console will be accessed via ingress routing (e.g., /minio-console)
  const consoleUrl = deploymentConfig.domain 
    ? pulumi.Output.create(`https://${deploymentConfig.domain}/minio-console`)
    : pulumi.interpolate`https://${name}.ondigitalocean.app/minio-console`;

  return { apiUrl, consoleUrl };
}

export function createMinioServices(name: string): {
  minio: MinioService;
} {
  // Generate credentials (static per stack)
  const credentials = generateMinioCredentials(name);
  
  // Generate URLs
  const urls = generateMinioUrls(name);
  
  // Get configuration
  const deploymentConfig = config.get('deployment');
  
  // Assemble MinIO service args
  const minioArgs: MinioServiceArgs = {
    rootUser: credentials.username,
    rootPassword: credentials.password,
    apiUrl: urls.apiUrl,
    consoleUrl: urls.consoleUrl,
    instanceSize: 'basic-xs', // Could be made configurable
    debug: deploymentConfig.environment === 'development',
  };
  
  const minio = new MinioService(name, minioArgs);
  
  return { minio };
}