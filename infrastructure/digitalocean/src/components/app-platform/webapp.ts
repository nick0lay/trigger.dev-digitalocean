import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../../config';
import { serviceHealthChecks } from '../../utils/health-checks';

// Service configuration interfaces
export interface WebappServiceArgs {
  // Infrastructure dependencies
  databaseUrl: pulumi.Output<string>;
  redisUrl: pulumi.Output<string>;
  dockerProxyUrl: pulumi.Output<string>;
  supervisorUrl: pulumi.Output<string>;
  minioUrl?: pulumi.Output<string>;
  registryUrl?: pulumi.Output<string>;
  clickhouseUrl?: pulumi.Output<string>;
  electricUrl?: pulumi.Output<string>;
  
  // Individual service connection details (from service objects)
  redisHost?: pulumi.Output<string>;
  redisPort?: pulumi.Output<number>;
  redisPassword?: pulumi.Output<string>;
  redisUsername?: pulumi.Output<string>;
  
  // Configuration values (passed from config)
  appUrl: pulumi.Output<string>;
  instanceSize: string;
  instanceCount: number;
  environment: string;
  imageTag: string;
  logLevel?: string;
  telemetryEnabled?: boolean;
  maxConcurrentRuns?: number;
  
  // Security configuration
  minioRootUser?: string;
  minioRootPassword?: string;
  dockerRegistryUsername?: string;
  dockerRegistryPassword?: string;
  
  // Secrets
  secrets: {
    sessionSecret: pulumi.Output<string>;
    magicLinkSecret: pulumi.Output<string>;
    encryptionKey: pulumi.Output<string>;
    managedWorkerSecret: pulumi.Output<string>;
  };
}

export class WebappService {
  public service: digitalocean.types.input.AppSpecService;

  constructor(name: string, args: WebappServiceArgs) {

    const envVars: digitalocean.types.input.AppSpecServiceEnv[] = [
      // Core URLs
      { key: 'APP_ORIGIN', value: args.appUrl },
      { key: 'LOGIN_ORIGIN', value: args.appUrl },
      { key: 'API_ORIGIN', value: args.appUrl },
      
      // Database connections
      { key: 'DATABASE_URL', value: args.databaseUrl },
      { key: 'DIRECT_URL', value: args.databaseUrl },
      { key: 'REDIS_URL', value: args.redisUrl },
      
      // Individual Redis connection details (required by Trigger.dev)
      ...(args.redisHost ? [{ key: 'REDIS_HOST', value: args.redisHost }] : []),
      ...(args.redisPort ? [{ key: 'REDIS_PORT', value: pulumi.interpolate`${args.redisPort}` }] : []),
      ...(args.redisPassword ? [{ key: 'REDIS_PASSWORD', value: args.redisPassword, type: 'SECRET' }] : []),
      ...(args.redisUsername ? [{ key: 'REDIS_USERNAME', value: args.redisUsername }] : []),
      
      // Docker and Supervisor
      { key: 'DOCKER_HOST', value: args.dockerProxyUrl },
      { key: 'SUPERVISOR_URL', value: args.supervisorUrl },
      
      // Security secrets
      { key: 'SESSION_SECRET', value: args.secrets.sessionSecret, type: 'SECRET' },
      { key: 'MAGIC_LINK_SECRET', value: args.secrets.magicLinkSecret, type: 'SECRET' },
      { key: 'ENCRYPTION_KEY', value: args.secrets.encryptionKey, type: 'SECRET' },
      { key: 'MANAGED_WORKER_SECRET', value: args.secrets.managedWorkerSecret, type: 'SECRET' },
      
      // Application settings
      { key: 'NODE_ENV', value: args.environment },
      { key: 'LOG_LEVEL', value: args.logLevel || 'info' },
      { key: 'APP_LOG_LEVEL', value: 'debug' },
      { key: 'TELEMETRY_ENABLED', value: String(args.telemetryEnabled ?? false) },
      { key: 'MAX_CONCURRENT_RUNS', value: String(args.maxConcurrentRuns ?? 10) },
      
      // Runtime configuration
      { key: 'PORT', value: '3030' },
      { key: 'NODE_MAX_OLD_SPACE_SIZE', value: '4096' },
      { key: 'GRACEFUL_SHUTDOWN_TIMEOUT', value: '1000' },
      
      // Trigger.dev Core
      { key: 'TRIGGER_API_URL', value: args.appUrl },
      { key: 'TRIGGER_SECRET_KEY', value: args.secrets.sessionSecret, type: 'SECRET' },
      { key: 'TRIGGER_CLI_TAG', value: 'v4' },
      { key: 'TRIGGER_TELEMETRY_DISABLED', value: '1' },
      
      // Worker Bootstrap
      { key: 'TRIGGER_BOOTSTRAP_ENABLED', value: '0' },
      { key: 'TRIGGER_BOOTSTRAP_WORKER_GROUP_NAME', value: 'digitalocean' },
      
      // Deployment Configuration
      { key: 'DEPLOY_TIMEOUT_MS', value: '480000' },
      { key: 'DEPLOY_IMAGE_PLATFORM', value: 'linux/amd64' },
      { key: 'DEPLOY_REGISTRY_NAMESPACE', value: 'trigger' },
      
      // Features
      { key: 'AUTH_PROVIDERS', value: 'email,github' },
      { key: 'RUNTIME_VERSION', value: 'v4.0.0' },
    ];

    // Add optional services if configured
    if (args.minioUrl) {
      envVars.push(
        { key: 'OBJECT_STORE_BASE_URL', value: args.minioUrl },
        { key: 'OBJECT_STORE_ACCESS_KEY_ID', value: args.minioRootUser || 'admin' },
        { key: 'OBJECT_STORE_SECRET_ACCESS_KEY', value: args.minioRootPassword || '', type: 'SECRET' }
      );
    }

    if (args.registryUrl) {
      envVars.push(
        { key: 'DOCKER_REGISTRY_URL', value: args.registryUrl },
        { key: 'DEPLOY_REGISTRY_HOST', value: args.registryUrl },
        { key: 'DOCKER_REGISTRY_USERNAME', value: args.dockerRegistryUsername || 'registry-user' },
        { key: 'DOCKER_REGISTRY_PASSWORD', value: args.dockerRegistryPassword || '', type: 'SECRET' }
      );
    }

    if (args.clickhouseUrl) {
      envVars.push(
        { key: 'CLICKHOUSE_URL', value: args.clickhouseUrl }
      );
    }

    if (args.electricUrl) {
      envVars.push(
        { key: 'ELECTRIC_URL', value: args.electricUrl }
      );
    }

    this.service = {
      name: `${name}-webapp`, // Use name as prefix
      image: {
        registryType: 'GHCR',
        registry: 'ghcr.io',
        repository: 'triggerdotdev/trigger.dev',
        tag: args.imageTag,
      },
      instanceSizeSlug: args.instanceSize,
      instanceCount: args.instanceCount,
      httpPort: 3030,
      envs: envVars,
      healthCheck: serviceHealthChecks.webapp,
      // Let container use default ENTRYPOINT - official containers know how to start
    };
  }

  public getServiceSpec(): digitalocean.types.input.AppSpecService {
    return this.service;
  }
}

// Legacy interface for backward compatibility
export interface WebappConfig {
  databaseUrl: pulumi.Output<string>;
  redisUrl: pulumi.Output<string>;
  dockerProxyUrl: pulumi.Output<string>;
  supervisorUrl: pulumi.Output<string>;
  minioUrl?: pulumi.Output<string>;
  registryUrl?: pulumi.Output<string>;
  clickhouseUrl?: pulumi.Output<string>;
  electricUrl?: pulumi.Output<string>;
  secrets: {
    sessionSecret: pulumi.Output<string>;
    magicLinkSecret: pulumi.Output<string>;
    encryptionKey: pulumi.Output<string>;
    managedWorkerSecret: pulumi.Output<string>;
  };
}

// Helper functions for generating webapp configuration
function generateAppUrl(name: string): pulumi.Output<string> {
  const deploymentConfig = config.get('deployment');
  
  return deploymentConfig.domain 
    ? pulumi.Output.create(`https://${deploymentConfig.domain}`)
    : pulumi.interpolate`https://${name}.ondigitalocean.app`;
}

// Factory function ties everything together
export function createWebappService(
  name: string, 
  webappConfig: WebappConfig,
  redisService?: { 
    getHost(): pulumi.Output<string>; 
    getPort(): pulumi.Output<number>;
    getPassword(): pulumi.Output<string>;
    getUsername(): pulumi.Output<string>;
  }
): WebappService {
  // Generate app URL
  const appUrl = generateAppUrl(name);
  
  // Get configuration from schema
  const appConfig = config.get('app');
  const deploymentConfig = config.get('deployment');
  const triggerConfig = config.get('trigger');
  const securityConfig = config.get('security');
  
  // Assemble webapp service args
  const args: WebappServiceArgs = {
    // Infrastructure dependencies
    databaseUrl: webappConfig.databaseUrl,
    redisUrl: webappConfig.redisUrl,
    dockerProxyUrl: webappConfig.dockerProxyUrl,
    supervisorUrl: webappConfig.supervisorUrl,
    minioUrl: webappConfig.minioUrl,
    registryUrl: webappConfig.registryUrl,
    clickhouseUrl: webappConfig.clickhouseUrl,
    electricUrl: webappConfig.electricUrl,
    
    // Individual service connection details (direct service access pattern)
    redisHost: redisService?.getHost(),
    redisPort: redisService?.getPort(),
    redisPassword: redisService?.getPassword(),
    redisUsername: redisService?.getUsername(),
    
    // Configuration values
    appUrl: appUrl,
    instanceSize: appConfig.instanceSize,
    instanceCount: appConfig.instanceCount,
    environment: deploymentConfig.environment,
    imageTag: triggerConfig.imageTag,
    logLevel: triggerConfig.logLevel,
    telemetryEnabled: triggerConfig.telemetryEnabled,
    maxConcurrentRuns: triggerConfig.maxConcurrentRuns,
    
    // Security configuration
    minioRootUser: securityConfig.minioRootUser,
    minioRootPassword: securityConfig.minioRootPassword,
    dockerRegistryUsername: securityConfig.dockerRegistryUsername,
    dockerRegistryPassword: securityConfig.dockerRegistryPassword,
    
    // Secrets
    secrets: webappConfig.secrets,
  };
  
  return new WebappService(name, args);
}

// Backward compatibility function that returns service spec
export function createWebappServiceSpec(
  name: string, 
  config: WebappConfig
): digitalocean.types.input.AppSpecService {
  const webapp = createWebappService(name, config);
  return webapp.getServiceSpec();
}