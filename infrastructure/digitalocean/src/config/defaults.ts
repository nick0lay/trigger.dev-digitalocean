import { TriggerDevConfig } from './schema';

export const defaultConfig: Partial<TriggerDevConfig> = {
  deployment: {
    mode: 'quick-start',
    environment: 'development',
    name: 'trigger-dev',
  },

  app: {
    instanceSize: 'basic-xxs',
    instanceCount: 1,
    autoscaling: {
      enabled: false,
      minInstances: 1,
      maxInstances: 3,
      cpuThreshold: 80,
    },
  },

  supervisor: {
    instanceSize: 'basic-xs',
    logLevel: 'info',
    enabled: true,
  },

  database: {
    postgres: {
      useManaged: true,
      size: 'db-s-1vcpu-1gb',
      nodeCount: 1,
    },
    redis: {
      useManaged: true,
      size: 'db-s-1vcpu-1gb',
    },
    clickhouse: {
      instanceSize: 'basic-xs',
    },
  },

  droplet: {
    size: 's-2vcpu-4gb',
    monitoring: true,
  },

  storage: {
    spaces: {
      enabled: false,
    },
    volumes: {
      enabled: false,
      size: 10,
    },
  },

  networking: {
    vpc: {
      enabled: true,
      cidr: '10.20.0.0/16',
    },
    firewall: {
      enabled: true,
      inboundRules: [
        {
          protocol: 'tcp',
          ports: '22',
          sources: ['0.0.0.0/0'],
        },
        {
          protocol: 'tcp',
          ports: '80',
          sources: ['0.0.0.0/0'],
        },
        {
          protocol: 'tcp',
          ports: '443',
          sources: ['0.0.0.0/0'],
        },
      ],
      outboundRules: [
        {
          protocol: 'tcp',
          ports: 'all',
          destinations: ['0.0.0.0/0'],
        },
        {
          protocol: 'udp',
          ports: 'all',
          destinations: ['0.0.0.0/0'],
        },
      ],
    },
    loadBalancer: {
      enabled: false,
      algorithm: 'round_robin',
    },
  },

  trigger: {
    imageTag: 'v4.0.0',
    logLevel: 'info',
    telemetryEnabled: false,
    maxConcurrentRuns: 10,
  },
};

export const productionDefaults: Partial<TriggerDevConfig> = {
  ...defaultConfig,
  deployment: {
    mode: 'production' as const,
    environment: 'production' as const,
    name: 'trigger-dev',
  },
  app: {
    instanceSize: 'professional-xs',
    instanceCount: 2,
    autoscaling: {
      enabled: true,
      minInstances: 2,
      maxInstances: 10,
      cpuThreshold: 75,
    },
  },
  database: {
    postgres: {
      useManaged: true,
      size: 'db-s-2vcpu-4gb',
      nodeCount: 2,
    },
    redis: {
      useManaged: true,
      size: 'db-s-1vcpu-2gb',
    },
    clickhouse: {
      instanceSize: 'basic-s',
    },
  },
  droplet: {
    size: 's-4vcpu-8gb',
    monitoring: true,
  },
  storage: {
    spaces: {
      enabled: true,
    },
    volumes: {
      enabled: true,
      size: 100,
    },
  },
  networking: {
    ...defaultConfig.networking,
    loadBalancer: {
      enabled: true,
      algorithm: 'least_connections',
    },
  },
};