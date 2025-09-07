import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../../config';

// Service configuration interfaces
export interface ClickHouseServiceArgs {
  instanceSize?: string;
  password: string;
  environment: string;
}

export class ClickHouseService {
  public service: digitalocean.types.input.AppSpecService;
  private serviceName: string;
  private password: string;

  constructor(name: string, args: ClickHouseServiceArgs) {
    this.serviceName = `${name}-clickhouse`;
    this.password = args.password;
    const envVars: digitalocean.types.input.AppSpecServiceEnv[] = [
      { key: 'CLICKHOUSE_ADMIN_USER', value: 'default' },
      { key: 'CLICKHOUSE_ADMIN_PASSWORD', value: args.password, type: 'SECRET' },
    ];

    this.service = {
      name: `${name}-clickhouse`,
      image: {
        registryType: 'DOCKER_HUB',
        registry: 'bitnami',
        repository: 'clickhouse',
        tag: 'latest',
      },
      instanceSizeSlug: args.instanceSize || 'basic-xs',
      instanceCount: 1,
      httpPort: 8123,
      envs: envVars,
      healthCheck: {
        httpPath: '/',
        initialDelaySeconds: 30,
        periodSeconds: 5,
        timeoutSeconds: 5,
        successThreshold: 1,
        failureThreshold: 5,
        port: 8123,
      },
    };
  }

  public getServiceSpec(): digitalocean.types.input.AppSpecService {
    return this.service;
  }

  public getDirectUrl(): pulumi.Output<string> {
    // Return direct service-to-service URL with authentication for internal use
    // Format: http://default:password@service-name:8123?secure=false
    return pulumi.Output.create(`https://default:${this.password}@${this.serviceName}:8123?secure=true`);
  }
}

// Factory function ties everything together
export function createClickHouseService(name: string): ClickHouseService {
  // Get configuration from schema
  const clickhouseConfig = config.get('database').clickhouse;
  const deploymentConfig = config.get('deployment');
  const securityConfig = config.get('security');
  
  // Assemble ClickHouse service args
  const args: ClickHouseServiceArgs = {
    instanceSize: clickhouseConfig.instanceSize || 'basic-xs',
    password: securityConfig.clickhousePassword || 'changeme123',
    environment: deploymentConfig.environment,
  };
  
  return new ClickHouseService(name, args);
}