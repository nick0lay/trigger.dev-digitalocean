import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../../config';
import { serviceHealthChecks } from '../../utils/health-checks';

// Service configuration interfaces
export interface RedisContainerServiceArgs {
  instanceSize?: string;
  password: string;
  environment: string;
}

export class RedisContainerService {
  public service: digitalocean.types.input.AppSpecService;
  private serviceName: string;
  private password: string;

  constructor(name: string, args: RedisContainerServiceArgs) {
    this.serviceName = `${name}-redis1`;
    this.password = args.password;

    const envVars: digitalocean.types.input.AppSpecServiceEnv[] = [
      { key: 'REDIS_PASSWORD', value: args.password, type: 'SECRET' },
      { key: 'REDIS_DISABLE_COMMANDS', value: 'FLUSHDB,FLUSHALL,CONFIG' },
    ];

    this.service = {
      name: `${name}-redis1`, // Use name as prefix
      image: {
        registryType: 'DOCKER_HUB',
        registry: 'bitnami',
        repository: 'redis',
        tag: '7.2',
      },
      instanceSizeSlug: args.instanceSize || 'basic-xs',
      instanceCount: 1,
      httpPort: 6379, // Required for ingress routing (prevents "/" conflict with webapp)
      envs: envVars,
      healthCheck: serviceHealthChecks.redis,
    };
  }

  public getServiceSpec(): digitalocean.types.input.AppSpecService {
    return this.service;
  }

  public getConnectionString(): pulumi.Output<string> {
    // Return Redis connection URL for internal use
    // Format: redis://default:password@service-name:6379
    return pulumi.Output.create(`redis://default:${this.password}@${this.serviceName}:6379`);
  }

  public getHost(): pulumi.Output<string> {
    return pulumi.Output.create(this.serviceName);
  }

  public getPort(): pulumi.Output<number> {
    return pulumi.Output.create(6379);
  }

  public getPassword(): pulumi.Output<string> {
    return pulumi.Output.create(this.password);
  }

  public getUsername(): pulumi.Output<string> {
    return pulumi.Output.create('default');
  }
}

// Factory function ties everything together
export function createRedisContainerService(name: string): RedisContainerService {
  // Get configuration from schema
  const deploymentConfig = config.get('deployment');
  const securityConfig = config.get('security');
  
  // Generate Redis password
  const redisPassword = securityConfig.redisPassword || 'changeme123';
  
  // Assemble Redis service args
  const args: RedisContainerServiceArgs = {
    instanceSize: 'basic-xs',
    password: redisPassword,
    environment: deploymentConfig.environment,
  };
  
  return new RedisContainerService(name, args);
}