import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../../config';

export class VpcNetwork {
  public vpc: digitalocean.Vpc;
  public vpcId: pulumi.Output<string>;
  public ipRange: pulumi.Output<string>;

  constructor(name: string) {
    const vpcConfig = config.get('networking').vpc;
    
    if (!vpcConfig?.enabled) {
      // Create a minimal VPC even if not explicitly enabled
      this.vpc = new digitalocean.Vpc(`${name}-vpc`, {
        name: `${name}-vpc`,
        region: config.get('digitalocean').region,
        ipRange: '10.20.0.0/16',
        description: `VPC for ${name} trigger.dev deployment`,
      });
    } else {
      this.vpc = new digitalocean.Vpc(`${name}-vpc`, {
        name: `${name}-vpc`,
        region: config.get('digitalocean').region,
        ipRange: vpcConfig.cidr || '10.20.0.0/16',
        description: `VPC for ${name} trigger.dev deployment`,
      });
    }

    this.vpcId = this.vpc.id;
    this.ipRange = this.vpc.ipRange;
  }

  public getVpcUrn(): pulumi.Output<string> {
    return this.vpc.urn;
  }

  public getVpcId(): pulumi.Output<string> {
    return this.vpcId;
  }

  public getIpRange(): pulumi.Output<string> {
    return this.ipRange;
  }
}

export function createVpcNetwork(name: string): VpcNetwork {
  return new VpcNetwork(name);
}