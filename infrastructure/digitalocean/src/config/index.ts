import * as pulumi from '@pulumi/pulumi';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { TriggerDevConfig, DeploymentMode, Environment } from './schema';
import { defaultConfig, productionDefaults } from './defaults';

export class ConfigLoader {
  private config: TriggerDevConfig;
  private pulumiConfig: pulumi.Config;

  constructor() {
    this.pulumiConfig = new pulumi.Config();
    this.config = this.loadConfiguration();
  }

  private loadConfiguration(): TriggerDevConfig {
    // Load environment variables from .env file if exists
    const envPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
    }

    // Determine deployment mode
    const deploymentMode = this.getDeploymentMode();
    
    // Start with defaults based on deployment mode
    const baseConfig = deploymentMode === 'production' ? productionDefaults : defaultConfig;
    
    // Load environment-specific config if exists
    const environment = this.getEnvironment();
    const envConfigPath = path.resolve(process.cwd(), 'environments', `${environment}.json`);
    let envConfig = {};
    if (fs.existsSync(envConfigPath)) {
      envConfig = JSON.parse(fs.readFileSync(envConfigPath, 'utf-8'));
    }

    // Merge configurations
    const config: TriggerDevConfig = this.deepMerge(
      baseConfig as TriggerDevConfig,
      envConfig as Partial<TriggerDevConfig>,
      this.getOverrides()
    );

    // Generate secrets if not provided
    this.generateSecrets(config);

    // Validate configuration
    this.validateConfiguration(config);

    return config;
  }

  private getDeploymentMode(): DeploymentMode {
    return (
      this.pulumiConfig.get('deploymentMode') ||
      process.env.DEPLOYMENT_MODE ||
      'quick-start'
    ) as DeploymentMode;
  }

  private getEnvironment(): Environment {
    return (
      this.pulumiConfig.get('environment') ||
      process.env.ENVIRONMENT ||
      'development'
    ) as Environment;
  }

  private getOverrides(): Partial<TriggerDevConfig> {
    return {
      digitalocean: {
        token: process.env.DIGITALOCEAN_TOKEN || this.pulumiConfig.get('digitaloceanToken') || '',
        region: process.env.DIGITALOCEAN_REGION || this.pulumiConfig.get('region') || 'nyc1',
        project: process.env.DIGITALOCEAN_PROJECT || this.pulumiConfig.get('project'),
      },
      deployment: {
        mode: this.getDeploymentMode(),
        environment: this.getEnvironment(),
        name: this.pulumiConfig.get('appName') || process.env.APP_NAME || 'trigger-dev',
        domain: this.pulumiConfig.get('domain') || process.env.APP_DOMAIN,
      },
      trigger: {
        imageTag: this.pulumiConfig.get('imageTag') || process.env.TRIGGER_IMAGE_TAG || 'v4.0.0',
      },
      // Add more overrides from environment variables
      database: {
        postgres: {
          useManaged: process.env.EXTERNAL_POSTGRES_URL ? false : true,
          externalUrl: process.env.EXTERNAL_POSTGRES_URL,
          size: process.env.DATABASE_SIZE || defaultConfig.database?.postgres?.size,
        },
        redis: {
          useManaged: process.env.EXTERNAL_REDIS_URL ? false : true,
          externalUrl: process.env.EXTERNAL_REDIS_URL,
          size: process.env.REDIS_SIZE || defaultConfig.database?.redis?.size,
        },
        clickhouse: {
          instanceSize: process.env.CLICKHOUSE_INSTANCE_SIZE || defaultConfig.database?.clickhouse?.instanceSize,
        },
      },
      droplet: {
        size: process.env.DROPLET_SIZE || defaultConfig.droplet?.size!,
      },
      networking: {
        vpc: {
          enabled: defaultConfig.networking?.vpc?.enabled ?? true,
          cidr: process.env.VPC_CIDR || defaultConfig.networking?.vpc?.cidr,
        },
      },
      security: {
        sessionSecret: process.env.SESSION_SECRET,
        magicLinkSecret: process.env.MAGIC_LINK_SECRET,
        encryptionKey: process.env.ENCRYPTION_KEY,
        managedWorkerSecret: process.env.MANAGED_WORKER_SECRET,
        redisPassword: process.env.REDIS_PASSWORD,
      },
    };
  }

  private generateSecrets(config: TriggerDevConfig): void {
    config.security = config.security || {};
    
    // Generate docker registry credentials (used by registry and webapp components)
    config.security.dockerRegistryUsername = config.security.dockerRegistryUsername || 'registry-user';
    config.security.dockerRegistryPassword = config.security.dockerRegistryPassword || this.generateRandomPassword(16);
    
    // Generate MinIO credentials (used by webapp component)
    config.security.minioRootUser = config.security.minioRootUser || 'admin';
    config.security.minioRootPassword = config.security.minioRootPassword || this.generateRandomPassword(16);
    
    // Generate ClickHouse password (for future use)
    config.security.clickhousePassword = config.security.clickhousePassword || this.generateRandomPassword(16);
    
    // Generate Redis password (for redis container service)
    config.security.redisPassword = config.security.redisPassword || this.generateRandomPassword(16);
    
    // Note: Main application secrets (sessionSecret, magicLinkSecret, encryptionKey, managedWorkerSecret) 
    // are now generated via Pulumi's RandomPassword resources for better persistence across deployments
  }

  private generateRandomPassword(length: number): string {
    const crypto = require('crypto');
    return crypto.randomBytes(length).toString('hex').substring(0, length);
  }

  private validateConfiguration(config: TriggerDevConfig): void {
    // Validate required fields
    if (!config.digitalocean?.token) {
      throw new Error('DigitalOcean API token is required');
    }
    
    if (!config.deployment?.name) {
      throw new Error('Deployment name is required');
    }
    
    // Validate deployment mode
    const validModes = ['quick-start', 'production', 'custom'];
    if (!validModes.includes(config.deployment.mode)) {
      throw new Error(`Invalid deployment mode: ${config.deployment.mode}`);
    }
    
    // Validate environment
    const validEnvs = ['development', 'staging', 'production'];
    if (!validEnvs.includes(config.deployment.environment)) {
      throw new Error(`Invalid environment: ${config.deployment.environment}`);
    }
    
    // Validate external service URLs if provided
    if (config.database?.postgres?.externalUrl) {
      try {
        new URL(config.database.postgres.externalUrl);
      } catch {
        throw new Error('Invalid external PostgreSQL URL');
      }
    }
    
    if (config.database?.redis?.externalUrl) {
      try {
        new URL(config.database.redis.externalUrl);
      } catch {
        throw new Error('Invalid external Redis URL');
      }
    }
  }

  private deepMerge(...objects: any[]): any {
    const result: any = {};
    
    for (const obj of objects) {
      if (!obj) continue;
      
      for (const key in obj) {
        if (obj.hasOwnProperty(key)) {
          if (obj[key] && typeof obj[key] === 'object' && !Array.isArray(obj[key])) {
            result[key] = this.deepMerge(result[key], obj[key]);
          } else if (obj[key] !== undefined) {
            result[key] = obj[key];
          }
        }
      }
    }
    
    return result;
  }

  public getConfig(): TriggerDevConfig {
    return this.config;
  }

  public get<K extends keyof TriggerDevConfig>(key: K): TriggerDevConfig[K] {
    return this.config[key];
  }

  public getDatabaseUrl(): string {
    if (this.config.database.postgres.externalUrl) {
      return this.config.database.postgres.externalUrl;
    }
    // Will be generated after database creation
    return '';
  }

  public getRedisUrl(): string {
    if (this.config.database.redis.externalUrl) {
      return this.config.database.redis.externalUrl;
    }
    // Will be generated after Redis creation
    return '';
  }

  public getAppUrl(): string {
    const protocol = this.config.deployment.domain ? 'https' : 'http';
    const host = this.config.deployment.domain || 'localhost:8030';
    return `${protocol}://${host}`;
  }
}

export const config = new ConfigLoader();
export * from './schema';
export * from './defaults';