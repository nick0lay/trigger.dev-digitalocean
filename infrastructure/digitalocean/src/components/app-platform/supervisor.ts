import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../../config';
import { serviceHealthChecks } from '../../utils/health-checks';

// Service configuration interfaces
export interface SupervisorServiceArgs {
  dockerProxyUrl: pulumi.Output<string>;
  managedWorkerSecret: pulumi.Output<string>;
  serviceUrl: pulumi.Output<string>;
  webappApiUrl: pulumi.Output<string>;
  instanceSize?: string;
  logLevel?: string;
  debug?: boolean;
  registryUrl?: pulumi.Output<string>;
  otelEndpoint?: pulumi.Output<string>;
  workerToken?: string;
}

export class SupervisorService {
  public service: digitalocean.types.input.AppSpecService;
  public serviceUrl: pulumi.Output<string>;

  constructor(name: string, args: SupervisorServiceArgs) {
    this.serviceUrl = args.serviceUrl;
    
    const deploymentConfig = config.get('deployment');
    const triggerConfig = config.get('trigger');

    const envVars: digitalocean.types.input.AppSpecServiceEnv[] = [
      { key: 'DOCKER_HOST', value: args.dockerProxyUrl },
      { key: 'SUPERVISOR_PORT', value: '8020' },
      { key: 'LOG_LEVEL', value: args.logLevel || 'info' },
      { key: 'NODE_ENV', value: deploymentConfig.environment === 'production' ? 'production' : 'development' },
      { key: 'MANAGED_WORKER_SECRET', value: args.managedWorkerSecret, type: 'SECRET' },
      
      // Debug and machine settings
      { key: 'DEBUG', value: args.debug ? '1' : '0' },
      { key: 'ENFORCE_MACHINE_PRESETS', value: '1' },
      
      // Trigger.dev configuration
      { key: 'TRIGGER_API_URL', value: args.webappApiUrl },
      { key: 'TRIGGER_DEQUEUE_INTERVAL_MS', value: '1000' },
      { key: 'TRIGGER_WORKLOAD_API_DOMAIN', value: args.serviceUrl },
      { key: 'TRIGGER_WORKLOAD_API_PORT_EXTERNAL', value: '8020' },
      
      // Optional configurations
      ...(args.workerToken ? [{ key: 'TRIGGER_WORKER_TOKEN', value: args.workerToken }] : []),
      ...(args.registryUrl ? [{ key: 'DOCKER_REGISTRY_URL', value: args.registryUrl }] : []),
      ...(args.otelEndpoint ? [{ key: 'OTEL_EXPORTER_OTLP_ENDPOINT', value: args.otelEndpoint }] : []),
    ];

    this.service = {
      name: `${name}-supervisor`,
      image: {
        registryType: 'GHCR',
        registry: 'ghcr.io',
        repository: 'triggerdotdev/supervisor',
        tag: triggerConfig.imageTag,
      },
      instanceSizeSlug: args.instanceSize || 'basic-xs',
      instanceCount: 1,
      httpPort: 8020,
      envs: envVars,
      healthCheck: serviceHealthChecks.supervisor,
    };
  }

  public getServiceSpec(): digitalocean.types.input.AppSpecService {
    return this.service;
  }

  public getServiceUrl(): pulumi.Output<string> {
    return this.serviceUrl;
  }
}

// Helper functions for generating supervisor configuration
function generateSupervisorUrl(name: string): pulumi.Output<string> {
  const deploymentConfig = config.get('deployment');
  
  return deploymentConfig.domain 
    ? pulumi.Output.create(`https://supervisor.${deploymentConfig.domain}`)
    : pulumi.interpolate`https://${name}-supervisor.ondigitalocean.app`;
}

export function createSupervisorService(
  name: string,
  dockerProxyUrl: pulumi.Output<string>,
  managedWorkerSecret: pulumi.Output<string>,
  webappApiUrl: pulumi.Output<string>,
  registryUrl?: pulumi.Output<string>,
  otelEndpoint?: pulumi.Output<string>,
  workerToken?: string
): SupervisorService {
  // Generate service URL
  const serviceUrl = generateSupervisorUrl(name);
  
  // Get configuration
  const deploymentConfig = config.get('deployment');
  const supervisorConfig = config.get('supervisor');
  
  // Assemble supervisor service args
  const supervisorArgs: SupervisorServiceArgs = {
    dockerProxyUrl: dockerProxyUrl,
    managedWorkerSecret: managedWorkerSecret,
    serviceUrl: serviceUrl,
    webappApiUrl: webappApiUrl,
    instanceSize: supervisorConfig.instanceSize || 'basic-xs',
    logLevel: supervisorConfig.logLevel || (deploymentConfig.environment === 'development' ? 'debug' : 'info'),
    debug: deploymentConfig.environment === 'development',
    registryUrl: registryUrl,
    otelEndpoint: otelEndpoint,
    workerToken: workerToken,
  };
  
  const supervisor = new SupervisorService(name, supervisorArgs);
  
  return supervisor;
}