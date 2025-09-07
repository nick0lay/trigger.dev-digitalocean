import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../../config';

// Service configuration interfaces
export interface RedisDatabaseArgs {
  useManaged: boolean;
  externalUrl?: string;
  size?: string;
  region: string;
}

export class RedisDatabase {
  public database?: digitalocean.DatabaseCluster;
  public connectionString: pulumi.Output<string>;
  public host: pulumi.Output<string>;
  public port: pulumi.Output<number>;
  private name: string;

  constructor(name: string, args: RedisDatabaseArgs) {
    this.name = name;
    if (args.externalUrl) {
      // Use external Redis database
      this.connectionString = pulumi.Output.create(args.externalUrl);
      const url = new URL(args.externalUrl);
      this.host = pulumi.Output.create(url.hostname);
      this.port = pulumi.Output.create(parseInt(url.port) || 6379);
    } else if (args.useManaged) {
      // Create managed Redis database
      this.database = new digitalocean.DatabaseCluster(`${name}-redis`, {
        name: `${name}-redis`,
        engine: 'valkey',
        version: '8',
        size: args.size || 'db-s-1vcpu-1gb',
        region: args.region,
        nodeCount: 1, // Valkey doesn't support clustering in DO managed databases
        tags: [`${name}-redis`, 'trigger-dev', 'database'],
      });

      this.connectionString = pulumi.interpolate`redis://${this.database.user}:${this.database.password}@${this.database.host}:${this.database.port}`;
      this.host = this.database.host;
      this.port = this.database.port;
      
    } else {
      throw new Error('Redis configuration must specify either external URL or managed database');
    }
  }

  public getConnectionString(): pulumi.Output<string> {
    return this.connectionString;
  }

  public getHost(): pulumi.Output<string> {
    return this.host;
  }

  public getPort(): pulumi.Output<number> {
    return this.port;
  }

  public getDatabaseId(): pulumi.Output<string> | undefined {
    return this.database?.id;
  }

  public createAppPlatformDbSpec(): digitalocean.types.input.AppSpecDatabase | undefined {
    if (!this.database) {
      return undefined;
    }

    return {
      name: `${this.name}-redis`,
      engine: 'VALKEY',
      version: '8',
      production: true, // Valkey only supports production databases in App Platform
      clusterName: this.database.name,
    };
  }
}

// Factory function ties everything together
export function createRedisDatabase(name: string): RedisDatabase {
  // Get configuration from schema
  const redisConfig = config.get('database').redis;
  const digitalOceanConfig = config.get('digitalocean');
  
  // Assemble redis args
  const args: RedisDatabaseArgs = {
    useManaged: redisConfig.useManaged,
    externalUrl: redisConfig.externalUrl,
    size: redisConfig.size || 'db-s-1vcpu-1gb',
    region: digitalOceanConfig.region,
  };
  
  return new RedisDatabase(name, args);
}