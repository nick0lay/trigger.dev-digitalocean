import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../../config';

// Service configuration interfaces
export interface ElectricServiceArgs {
  databaseUrl: pulumi.Output<string>;
  instanceSize?: string;
}

export class ElectricService {
  public service: digitalocean.types.input.AppSpecService;
  public serviceUrl: pulumi.Output<string>;

  constructor(name: string, args: ElectricServiceArgs) {
    // Generate service URL
    const deploymentConfig = config.get('deployment');
    this.serviceUrl = deploymentConfig.domain 
      ? pulumi.Output.create(`https://electric.${deploymentConfig.domain}`)
      : pulumi.interpolate`https://${name}-electric.ondigitalocean.app`;

    const envVars: digitalocean.types.input.AppSpecServiceEnv[] = [
      { key: 'DATABASE_URL', value: args.databaseUrl },
      { key: 'ELECTRIC_INSECURE', value: 'true' },
      { key: 'ELECTRIC_USAGE_REPORTING', value: 'false' },
    ];

    this.service = {
      name: `${name}-electric`,
      image: {
        registryType: 'DOCKER_HUB',
        registry: 'electricsql',
        repository: 'electric',
        tag: 'latest', // use latest stable version instead of specific version
      },
      instanceSizeSlug: args.instanceSize || 'basic-xs',
      instanceCount: 1,
      httpPort: 5432,
      envs: envVars,
      healthCheck: {
        httpPath: '/v1/health',
        initialDelaySeconds: 30,
        periodSeconds: 10,
        timeoutSeconds: 5,
        successThreshold: 1,
        failureThreshold: 5,
        port: 5432,
      },
    };
  }

  public getServiceSpec(): digitalocean.types.input.AppSpecService {
    return this.service;
  }

  public getServiceUrl(): pulumi.Output<string> {
    return this.serviceUrl;
  }
}

// Factory function ties everything together
export function createElectricService(name: string, databaseUrl: pulumi.Output<string>): ElectricService {
  // Assemble Electric service args
  const args: ElectricServiceArgs = {
    databaseUrl: databaseUrl,
    instanceSize: 'basic-xs', // Could be made configurable
  };
  
  return new ElectricService(name, args);
}