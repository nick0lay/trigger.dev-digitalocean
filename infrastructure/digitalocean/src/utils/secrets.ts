import * as pulumi from '@pulumi/pulumi';
import * as random from '@pulumi/random';

export class SecretsManager {
  private static instance: SecretsManager;
  private secrets: Map<string, pulumi.Output<string>> = new Map();

  private constructor() {}

  static getInstance(): SecretsManager {
    if (!SecretsManager.instance) {
      SecretsManager.instance = new SecretsManager();
    }
    return SecretsManager.instance;
  }

  generateSecret(name: string, length: number = 32): pulumi.Output<string> {
    if (!this.secrets.has(name)) {
      const secret = new random.RandomPassword(`${name}-secret`, {
        length: length,
        special: false,
      });
      this.secrets.set(name, secret.result);
    }
    return this.secrets.get(name)!;
  }

  generatePassword(name: string, length: number = 16, special: boolean = true): pulumi.Output<string> {
    const password = new random.RandomPassword(`${name}-password`, {
      length: length,
      special: special,
      minSpecial: special ? 2 : 0,
      minNumeric: 2,
      minUpper: 2,
      minLower: 2,
    });
    return password.result;
  }

  generateToken(name: string): pulumi.Output<string> {
    const token = new random.RandomUuid(`${name}-token`);
    return token.result;
  }

  getOrGenerate(name: string, value?: string, length: number = 32): pulumi.Output<string> {
    if (value) {
      return pulumi.Output.create(value);
    }
    return this.generateSecret(name, length);
  }
}

export const secretsManager = SecretsManager.getInstance();

export function generateDatabasePassword(dbName: string): pulumi.Output<string> {
  return secretsManager.generatePassword(dbName, 20, false);
}

export function generateApiKey(service: string): pulumi.Output<string> {
  return secretsManager.generateToken(`${service}-api`);
}

export function generateEncryptionKey(name: string): pulumi.Output<string> {
  return secretsManager.generateSecret(`${name}-encryption`, 64);
}

export function generateMinioPassword(name: string): pulumi.Output<string> {
  // Use generateSecret with caching to ensure static passwords per stack
  return secretsManager.generateSecret(`${name}-password`, 16);
}