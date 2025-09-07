# Trigger.dev DigitalOcean Infrastructure - Claude Memory

## Password Management Architecture

### Overview
The infrastructure uses a dual approach for secret/password generation to optimize for different use cases:

### 1. Pulumi-Generated Secrets (Persistent & Stable) 
**Used for main application secrets that need to remain consistent across deployments**

**Location:** `src/utils/secrets.ts` + `src/stacks/quick-start.ts`

**Secrets generated via `@pulumi/random`:**
- `sessionSecret` - Web session encryption key
- `magicLinkSecret` - Magic link authentication 
- `encryptionKey` - General application encryption
- `managedWorkerSecret` - Worker authentication between webapp and supervisor
- MinIO root password - Object storage authentication

**Key characteristics:**
- Uses `random.RandomPassword` resources stored in Pulumi state
- **Passwords remain the same across deployments** =
- Cached to prevent duplicate generation within same deployment
- Each password has unique resource name (e.g., `session-secret`, `managed-worker-secret`)

**Current implementation (with environment override support):**
```typescript
// Smart logic: use env var if set, otherwise generate via Pulumi
const sessionSecret = secretsManager.getOrGenerate('session', securityConfig.sessionSecret, 64);
const managedWorkerSecret = secretsManager.getOrGenerate('managed-worker', securityConfig.managedWorkerSecret, 64);
```

### 2. Config-Generated Secrets (Fallback Only) �
**Used only for fallback values when environment variables not provided**

**Location:** `src/config/index.ts`

**Secrets generated via Node.js crypto (ONLY as fallbacks):**
- `dockerRegistryPassword` - Docker registry authentication
- `minioRootPassword` - MinIO fallback (overridden by Pulumi version)
- `clickhousePassword` - Future use

**Key characteristics:**
- Uses `crypto.randomBytes()` - would change each deployment
- Only used if environment variables not set
- **Should be avoided for critical services**

### 3. Critical Fix Applied
**Issue:** Originally docker-proxy and webapp used different `managedWorkerSecret` sources:
- Docker-proxy: Config-generated (would change on redeploy) L
- Webapp: Pulumi-generated (stable) 

**Fix:** Modified docker-proxy to accept and use the same Pulumi-generated `managedWorkerSecret` as webapp.

**Implementation:** `src/components/droplet/docker-proxy.ts`
```typescript
constructor(name: string, vpcId: pulumi.Output<string>, managedWorkerSecret?: pulumi.Output<string>)
```

### 4. Password Stability Verification
**To verify passwords remain stable across deployments:**
1. Deploy: `npm run deploy`
2. Note service endpoints and credentials
3. Redeploy: `npm run deploy` 
4. Verify services still work (no auth failures)
5. Check Pulumi state contains same password resources

### 5. Best Practices
- **Always use Pulumi-generated secrets for inter-service communication**
- **Config-generated secrets are emergency fallbacks only**
- **Test password stability across deployments**
- **Monitor for authentication failures after redeployments**

### 6. Environment Variable Override ✅ **IMPLEMENTED**
**Smart Logic:** Environment variables override auto-generated secrets when provided.

**Current behavior:**
```bash
# In .env file:
SESSION_SECRET=my_custom_secret     # → Uses "my_custom_secret"
MAGIC_LINK_SECRET=my_magic_secret   # → Uses "my_magic_secret"
# ENCRYPTION_KEY not set            # → Auto-generates via Pulumi
```

**Implementation:**
```typescript
const sessionSecret = secretsManager.getOrGenerate('session', securityConfig.sessionSecret, 64);
```

**Logic Flow:**
1. Check if environment variable is set (e.g., `SESSION_SECRET`)
2. If set → use that value
3. If not set → generate random secret via Pulumi (persistent across deployments)

**Benefits:**
- Flexibility for custom secrets
- Migration from existing deployments
- Debugging with known values
- Default behavior still uses stable Pulumi generation

### 7. Recent Infrastructure Improvements ✅

**TypeScript Compilation Fixes (Latest):**
- ✅ Fixed firewall droplet ID type conversion (string → number)
- ✅ Fixed webapp autoDeploy property removal 
- ✅ Fixed outputs utility type casting
- ✅ Removed unused code and imports
- ✅ All TypeScript errors resolved

**Code Quality Improvements:**
- ✅ Removed dead code from config secret generation
- ✅ Unified secret management approach
- ✅ Added proper environment variable override logic
- ✅ Fixed managedWorkerSecret consistency between services

**Current Infrastructure Status:**
- ✅ All services use consistent, stable secrets
- ✅ TypeScript compilation clean
- ✅ Pulumi preview runs successfully  
- ✅ Environment variable overrides working
- ✅ Password persistence guaranteed across deployments

**Ready for deployment:** `npm run deploy` 🚀

## Service Creation Architecture Patterns

### Overview
All services follow consistent architectural patterns for maintainability, testability, and configuration management.

### 1. Service Creation Pattern ✅

**Template Structure (based on minio.ts and supervisor.ts):**

```typescript
// Service configuration interfaces
export interface ServiceNameArgs {
  requiredParam: pulumi.Output<string>;
  optionalParam?: string;
  serviceUrl: pulumi.Output<string>;
  // Use descriptive, typed parameters
}

export class ServiceNameService {
  public service: digitalocean.types.input.AppSpecService;
  public serviceUrl: pulumi.Output<string>;

  constructor(name: string, args: ServiceNameArgs) {
    // Use name as prefix for all resources
    this.serviceUrl = args.serviceUrl;
    
    this.service = {
      name: `${name}-service-name`, // Name as prefix
      // ... service configuration
    };
  }

  public getServiceSpec(): digitalocean.types.input.AppSpecService {
    return this.service;
  }
}

// Factory function ties everything together
export function createServiceNameService(
  name: string,
  dependencies: Dependencies
): ServiceNameService {
  // Generate URLs/credentials
  const serviceUrl = generateServiceUrl(name);
  
  // Get configuration from schema
  const serviceConfig = config.get('serviceName');
  
  // Assemble service args
  const args: ServiceNameArgs = {
    requiredParam: dependencies.param,
    serviceUrl: serviceUrl,
    optionalParam: serviceConfig.optionalParam || 'default',
  };
  
  return new ServiceNameService(name, args);
}
```

### 2. Key Architectural Decisions

**App Platform vs Droplet Decision Matrix:**

| Service Type | Use App Platform ✅ | Use Droplet ❌ |
|--------------|-------------------|----------------|
| Web Services | ✅ Webapp, MinIO, Supervisor | ❌ Direct docker access not needed |
| Docker Socket Access | ❌ Cannot access host docker | ✅ Docker-proxy only |
| Database Services | ✅ Managed databases preferred | ❌ Unless specific host requirements |
| Monitoring | ❌ Host metrics needed | ✅ Node-exporter, host monitoring |

**Example: Supervisor Service Migration**
- **Before:** Supervisor ran on droplet (unnecessary docker socket access)
- **After:** Supervisor runs on App Platform (better resource management)
- **Connection:** Supervisor connects to docker-proxy via private network

### 3. Service Configuration Schema Pattern

**Schema Definition (`src/config/schema.ts`):**
```typescript
// Add service configuration to main schema
export interface TriggerDevConfig {
  // ... other configs
  
  serviceName: {
    instanceSize?: string;
    enabled?: boolean;
    customParam?: string;
  };
}
```

**Defaults (`src/config/defaults.ts`):**
```typescript
export const defaultConfig: Partial<TriggerDevConfig> = {
  // ... other defaults
  
  serviceName: {
    instanceSize: 'basic-xs',
    enabled: true,
    customParam: 'default-value',
  },
};
```

### 4. URL Generation Patterns

**Standard URL Generation:**
```typescript
function generateServiceUrl(name: string): pulumi.Output<string> {
  const deploymentConfig = config.get('deployment');
  
  // Support both custom domains and default DigitalOcean domains
  return deploymentConfig.domain 
    ? pulumi.Output.create(`https://service.${deploymentConfig.domain}`)
    : pulumi.interpolate`https://${name}-service.ondigitalocean.app`;
}
```

### 5. Dependency Injection Best Practices

**✅ Good Pattern (Current):**
```typescript
// Services receive dependencies through constructor
const supervisor = createSupervisorService(name, dockerProxyUrl, managedWorkerSecret);
```

**❌ Avoid:**
```typescript
// Services accessing global config directly
const supervisor = new SupervisorService(name); // Bad - hidden dependencies
```

### 6. Service Integration in Stacks

**Stack Integration Pattern:**
```typescript
// 1. Create dependencies first
const dependency = createDependency(name);

// 2. Create service with dependencies
const service = createService(name, dependency.getOutput());

// 3. Add to App Platform
services: [
  webappService,
  service.getServiceSpec(),
],
```

### 7. Service Communication Patterns

**Network Communication:**
- **App Platform ↔ App Platform:** HTTPS with DigitalOcean domains
- **App Platform ↔ Droplet:** Private IP with specific ports
- **Internal App Platform:** Service name resolution within same app

**Examples:**
```typescript
// Webapp → Supervisor (both App Platform)
SUPERVISOR_URL=https://trigger-dev-supervisor.ondigitalocean.app

// Supervisor → Docker-proxy (App Platform → Droplet)
DOCKER_HOST=tcp://10.10.0.x:2375
```

### 8. Recent Service Architecture Improvements

**Latest Refactoring (Supervisor Service):**
- ✅ **Split Responsibilities:** Docker-proxy (droplet) vs Supervisor (App Platform)
- ✅ **Better Resource Utilization:** Each service right-sized for its needs
- ✅ **Consistent Patterns:** Following minio.ts architecture exactly
- ✅ **Configuration Schema:** Proper schema + defaults integration

**Service Creation Checklist:**
- [ ] Service class with typed args interface
- [ ] Name used as prefix for all resources  
- [ ] Factory function for dependency injection
- [ ] Configuration schema + defaults
- [ ] URL generation for custom/default domains
- [ ] Health checks defined
- [ ] Stack integration updated
- [ ] Connection URLs properly configured

**Infrastructure Status: Service Architecture Mature** 🏗️

## Service Configuration Philosophy ✅ **CRITICAL PATTERN**

### Overview
Different platforms require different approaches to service configuration. This pattern ensures single source of truth and reduces configuration duplication.

### Railway vs Pulumi Configuration Approach

**❌ Railway Pattern (Environment Variable References Only):**
```bash
# Must use env variable references - no direct service access
REDIS_HOST="${{Redis.RAILWAY_PRIVATE_DOMAIN}}"
REDIS_PORT="${{Redis.REDISPORT}}"
REDIS_PASSWORD="${{Redis.REDISPASSWORD}}"
OBJECT_STORE_BASE_URL="http://${{minio.RAILWAY_PRIVATE_DOMAIN}}:9000"
OBJECT_STORE_ACCESS_KEY_ID="${{minio.MINIO_ROOT_USER}}"
CLICKHOUSE_URL="http://${{ClickHouse.CLICKHOUSE_USER}}:${{ClickHouse.CLICKHOUSE_PASSWORD}}@${{ClickHouse.RAILWAY_PRIVATE_DOMAIN}}:8123"
```

**✅ Pulumi Pattern (Direct Service Access - PREFERRED):**
```typescript
// Single source of truth from service objects
const webappService = createWebappService(name, {
  // Get values directly from service objects
  redisUrl: redis.getConnectionString(),        // ✅ From RedisDatabase service
  databaseUrl: postgres.getConnectionString(),  // ✅ From PostgresDatabase service
  minioUrl: minio.getApiUrl(),                 // ✅ From MinioService
  clickhouseUrl: clickhouse.getConnectionString(), // ✅ From ClickHouseService
  supervisorUrl: supervisor.getServiceUrl(),   // ✅ From SupervisorService
  
  // Additional service-derived values
  minioCredentials: minio.getCredentials(),    // ✅ Access keys from service
  redisHost: redis.getHost(),                  // ✅ Individual components available
  redisPort: redis.getPort(),                  // ✅ When needed for specific configs
});
```

### Configuration Categories

**✅ Get From Services (Don't Duplicate):**
- Database connection strings (`redis.getConnectionString()`)
- Service URLs (`minio.getApiUrl()`, `supervisor.getServiceUrl()`)
- Service credentials (`minio.getCredentials()`)
- Individual connection details (`redis.getHost()`, `redis.getPort()`)

**✅ Add Only Non-Service Variables:**
- Runtime settings (`PORT`, `NODE_MAX_OLD_SPACE_SIZE`)
- Global flags (`TRIGGER_TELEMETRY_DISABLED`, `LOG_LEVEL`)
- Deployment configuration (`DEPLOY_TIMEOUT_MS`, `DEPLOY_IMAGE_PLATFORM`)
- Authentication tokens (generated secrets)

### Benefits of Pulumi Approach
- **Single Source of Truth:** Services define their configuration once
- **Type Safety:** Direct method calls vs string interpolation
- **No Duplication:** Avoid recreating service configuration in env vars
- **Maintainability:** Changes to service configuration automatically propagate
- **Debugging:** Clear dependency graph and value flow

### Implementation Pattern
```typescript
// Service defines its configuration
export class MinioService {
  public getApiUrl(): pulumi.Output<string> { return this.apiUrl; }
  public getCredentials(): { user: string, password: pulumi.Output<string> } {
    return { user: this.rootUser, password: this.rootPassword };
  }
}

// Webapp consumes service configuration
const webappArgs = {
  minioUrl: minio.getApiUrl(),                    // ✅ Direct service access
  minioUser: minio.getCredentials().user,         // ✅ Type-safe access
  minioPassword: minio.getCredentials().password, // ✅ Proper secret handling
  // NOT: hardcoded strings or env var references
};
```

**Current Status:** ✅ Implemented for core services (databases, MinIO, supervisor)