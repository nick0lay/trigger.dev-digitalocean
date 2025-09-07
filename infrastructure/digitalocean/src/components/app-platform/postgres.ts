import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../../config';

// Service configuration interfaces
export interface PostgresDatabaseArgs {
  useManaged: boolean;
  externalUrl?: string;
  size?: string;
  nodeCount?: number;
  region: string;
}

export class PostgresDatabase {
  public database?: digitalocean.DatabaseCluster;
  public connectionString: pulumi.Output<string>;
  public host: pulumi.Output<string>;
  public port: pulumi.Output<number>;
  private name: string;

  constructor(name: string, args: PostgresDatabaseArgs) {
    this.name = name;
    if (args.externalUrl) {
      // Use external PostgreSQL database
      this.connectionString = pulumi.Output.create(args.externalUrl);
      const url = new URL(args.externalUrl);
      this.host = pulumi.Output.create(url.hostname);
      this.port = pulumi.Output.create(parseInt(url.port) || 5432);
    } else if (args.useManaged) {
      // Create managed PostgreSQL database
      this.database = new digitalocean.DatabaseCluster(`${name}-postgres`, {
        name: `${name}-postgres`,
        engine: 'pg',
        version: '14',
        size: args.size || 'db-s-1vcpu-1gb',
        region: args.region,
        nodeCount: args.nodeCount || 1,
        tags: [`${name}-postgres`, 'trigger-dev', 'database'],
      });

      this.connectionString = pulumi.interpolate`postgresql://${this.database.user}:${this.database.password}@${this.database.host}:${this.database.port}/${this.database.database}?sslmode=require`;
      this.host = this.database.host;
      this.port = this.database.port;
      
      // Create database for the application
      new digitalocean.DatabaseDb(`${name}-app-db`, {
        clusterId: this.database.id,
        name: 'main',
      });

    } else {
      throw new Error('PostgreSQL configuration must specify either external URL or managed database');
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
      name: `${this.name}-postgres`,
      engine: 'PG',
      version: '14',
      production: true, // App Platform only supports production databases
      clusterName: this.database.name,
    };
  }
}

// Factory function ties everything together
export function createPostgresDatabase(name: string): PostgresDatabase {
  // Get configuration from schema
  const dbConfig = config.get('database').postgres;
  const digitalOceanConfig = config.get('digitalocean');
  
  // Assemble postgres args
  const args: PostgresDatabaseArgs = {
    useManaged: dbConfig.useManaged,
    externalUrl: dbConfig.externalUrl,
    size: dbConfig.size || 'db-s-1vcpu-1gb',
    nodeCount: dbConfig.nodeCount || 1,
    region: digitalOceanConfig.region,
  };
  
  return new PostgresDatabase(name, args);
}