export type DeploymentMode = 'quick-start' | 'production' | 'custom';
export type Environment = 'development' | 'staging' | 'production';

export interface TriggerDevConfig {
  // DigitalOcean Settings
  digitalocean: {
    token: string;
    region: string;
    project?: string;
  };

  // Deployment Settings
  deployment: {
    mode: DeploymentMode;
    environment: Environment;
    name: string;
    domain?: string;
  };

  // App Platform Settings
  app: {
    instanceSize: string;
    instanceCount: number;
    autoscaling?: {
      enabled: boolean;
      minInstances: number;
      maxInstances: number;
      cpuThreshold: number;
    };
  };

  // Supervisor Service Settings (App Platform)
  supervisor: {
    instanceSize?: string;
    logLevel?: string;
    enabled?: boolean;
  };

  // Database Settings
  database: {
    postgres: {
      useManaged: boolean;
      size?: string;
      externalUrl?: string;
      nodeCount?: number;
    };
    redis: {
      useManaged: boolean;
      size?: string;
      externalUrl?: string;
    };
    clickhouse: {
      instanceSize?: string;
    };
  };

  // Droplet Settings (for docker-proxy)
  droplet: {
    size: string;
    sshKeyIds?: string[];
    userData?: string;
    monitoring?: boolean;
  };

  // Storage Settings
  storage: {
    spaces?: {
      enabled: boolean;
      bucket?: string;
      region?: string;
    };
    volumes?: {
      enabled: boolean;
      size?: number;
    };
  };

  // Networking Settings
  networking: {
    vpc?: {
      enabled: boolean;
      cidr?: string;
    };
    firewall?: {
      enabled: boolean;
      inboundRules?: FirewallRule[];
      outboundRules?: FirewallRule[];
    };
    loadBalancer?: {
      enabled: boolean;
      algorithm?: string;
    };
  };

  // Security Settings
  security: {
    sessionSecret?: string;
    magicLinkSecret?: string;
    encryptionKey?: string;
    managedWorkerSecret?: string;
    dockerRegistryUsername?: string;
    dockerRegistryPassword?: string;
    minioRootUser?: string;
    minioRootPassword?: string;
    clickhousePassword?: string;
    redisPassword?: string;
  };

  // Trigger.dev Specific Settings
  trigger: {
    imageTag: string;
    logLevel?: string;
    telemetryEnabled?: boolean;
    maxConcurrentRuns?: number;
  };

  // External Services
  external?: {
    smtp?: {
      host: string;
      port: number;
      user: string;
      password: string;
      from: string;
    };
    github?: {
      appId: string;
      privateKey: string;
      webhookSecret: string;
    };
    slack?: {
      clientId: string;
      clientSecret: string;
    };
  };
}

export interface FirewallRule {
  protocol: 'tcp' | 'udp' | 'icmp';
  ports?: string;
  sources?: string[];
  destinations?: string[];
}