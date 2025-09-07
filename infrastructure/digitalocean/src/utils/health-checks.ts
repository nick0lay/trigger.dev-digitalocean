import * as digitalocean from '@pulumi/digitalocean';

export interface HealthCheckConfig {
  enabled: boolean;
  httpPath?: string;
  port?: number;
  protocol?: 'http' | 'tcp';
  initialDelaySeconds?: number;
  periodSeconds?: number;
  timeoutSeconds?: number;
  successThreshold?: number;
  failureThreshold?: number;
}

export const defaultHealthCheck: HealthCheckConfig = {
  enabled: true,
  httpPath: '/health',
  port: 3000,
  protocol: 'http',
  initialDelaySeconds: 30,
  periodSeconds: 10,
  timeoutSeconds: 5,
  successThreshold: 1,
  failureThreshold: 3,
};

export function createAppHealthCheck(config: Partial<HealthCheckConfig> = {}): digitalocean.types.input.AppSpecServiceHealthCheck {
  const mergedConfig = { ...defaultHealthCheck, ...config };
  
  return {
    httpPath: mergedConfig.httpPath,
    port: mergedConfig.port,
    initialDelaySeconds: mergedConfig.initialDelaySeconds,
    periodSeconds: mergedConfig.periodSeconds,
    timeoutSeconds: mergedConfig.timeoutSeconds,
    successThreshold: mergedConfig.successThreshold,
    failureThreshold: mergedConfig.failureThreshold,
  };
}

export const serviceHealthChecks = {
  webapp: createAppHealthCheck({
    httpPath: '/api/v1/health',
    port: 3030,
  }),
  
  supervisor: createAppHealthCheck({
    httpPath: '/health',
    port: 8020,
  }),
  
  postgres: createAppHealthCheck({
    protocol: 'tcp',
    port: 5432,
  }),
  
  redis: createAppHealthCheck({
    protocol: 'tcp',
    port: 6379,
  }),
  
  clickhouse: createAppHealthCheck({
    httpPath: '/ping',
    port: 8123,
  }),
  
  electric: createAppHealthCheck({
    httpPath: '/health',
    port: 3000,
  }),
  
  registry: createAppHealthCheck({
    httpPath: '/v2/',
    port: 5000,
  }),
  
  minio: createAppHealthCheck({
    httpPath: '/minio/health/ready',
    port: 9000,
  }),
};