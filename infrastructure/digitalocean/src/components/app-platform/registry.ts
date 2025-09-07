import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../../config';
import { serviceHealthChecks } from '../../utils/health-checks';

// Service configuration interfaces
export interface RegistryServiceArgs {
  registryUrl: pulumi.Output<string>;
  registryUsername: string;
  registryPassword: string;
  instanceSize?: string;
}

export class RegistryService {
  public service: digitalocean.types.input.AppSpecService;
  public registryUrl: pulumi.Output<string>;

  constructor(name: string, args: RegistryServiceArgs) {
    this.registryUrl = args.registryUrl;

    const envVars: digitalocean.types.input.AppSpecServiceEnv[] = [
      { key: 'REGISTRY_AUTH', value: 'htpasswd' },
      { key: 'REGISTRY_AUTH_HTPASSWD_REALM', value: 'Registry Realm' },
      { key: 'REGISTRY_AUTH_HTPASSWD_PATH', value: '/auth/htpasswd' },
      { key: 'REGISTRY_STORAGE', value: 'filesystem' },
      { key: 'REGISTRY_STORAGE_FILESYSTEM_ROOTDIRECTORY', value: '/var/lib/registry' },
      { key: 'REGISTRY_HTTP_ADDR', value: '0.0.0.0:5000' },
      { key: 'REGISTRY_STORAGE_DELETE_ENABLED', value: 'true' },
    ];

    this.service = {
      name: `${name}-registry`, // Use name as prefix
      image: {
        registryType: 'DOCKER_HUB',
        repository: 'registry',
        tag: '2',
      },
      instanceSizeSlug: args.instanceSize || 'basic-xs',
      instanceCount: 1,
      httpPort: 5000,
      envs: envVars,
      healthCheck: serviceHealthChecks.registry,
    };
  }

  public getServiceSpec(): digitalocean.types.input.AppSpecService {
    return this.service;
  }

  public getRegistryUrl(): pulumi.Output<string> {
    return this.registryUrl;
  }
}

// Helper functions for generating registry configuration
function generateRegistryUrl(name: string): pulumi.Output<string> {
  const deploymentConfig = config.get('deployment');
  
  // Generate registry URL based on deployment domain
  return deploymentConfig.domain 
    ? pulumi.Output.create(`https://registry.${deploymentConfig.domain}`)
    : pulumi.interpolate`https://${name}-registry.ondigitalocean.app`;
}

// Factory function ties everything together
export function createRegistryService(name: string): RegistryService {
  // Generate registry URL
  const registryUrl = generateRegistryUrl(name);
  
  // Get configuration from schema
  const securityConfig = config.get('security');
  
  // Assemble registry service args
  const args: RegistryServiceArgs = {
    registryUrl: registryUrl,
    registryUsername: securityConfig.dockerRegistryUsername || 'registry-user',
    registryPassword: securityConfig.dockerRegistryPassword || 'changeme123',
    instanceSize: 'basic-xs', // Could be made configurable via schema
  };
  
  return new RegistryService(name, args);
}