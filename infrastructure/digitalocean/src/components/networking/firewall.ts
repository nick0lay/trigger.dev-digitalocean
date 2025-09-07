import * as pulumi from '@pulumi/pulumi';
import * as digitalocean from '@pulumi/digitalocean';
import { config } from '../../config';

export interface FirewallResources {
  dropletIds?: pulumi.Output<number>[];
  tags?: string[];
}

export class Firewall {
  public firewall: digitalocean.Firewall;
  private name: string;

  constructor(name: string, resources: FirewallResources) {
    this.name = name;
    const firewallConfig = config.get('networking').firewall;

    if (!firewallConfig?.enabled) {
      // Create minimal firewall with basic rules
      this.firewall = this.createBasicFirewall(resources);
    } else {
      this.firewall = this.createConfiguredFirewall(resources, firewallConfig);
    }
  }

  private createBasicFirewall(resources: FirewallResources): digitalocean.Firewall {
    return new digitalocean.Firewall(`${this.name}-firewall`, {
      name: `${this.name}-firewall`,
      dropletIds: resources.dropletIds,
      tags: resources.tags,
      inboundRules: [
        {
          protocol: 'tcp',
          portRange: '22',
          sourceAddresses: ['0.0.0.0/0', '::/0'],
        },
        {
          protocol: 'tcp',
          portRange: '80',
          sourceAddresses: ['0.0.0.0/0', '::/0'],
        },
        {
          protocol: 'tcp',
          portRange: '443',
          sourceAddresses: ['0.0.0.0/0', '::/0'],
        },
        {
          protocol: 'icmp',
          sourceAddresses: ['0.0.0.0/0', '::/0'],
        },
      ],
      outboundRules: [
        {
          protocol: 'tcp',
          portRange: 'all',
          destinationAddresses: ['0.0.0.0/0', '::/0'],
        },
        {
          protocol: 'udp',
          portRange: 'all',
          destinationAddresses: ['0.0.0.0/0', '::/0'],
        },
        {
          protocol: 'icmp',
          destinationAddresses: ['0.0.0.0/0', '::/0'],
        },
      ],
    });
  }

  private createConfiguredFirewall(
    resources: FirewallResources,
    firewallConfig: any
  ): digitalocean.Firewall {
    const inboundRules: digitalocean.types.input.FirewallInboundRule[] = [];
    const outboundRules: digitalocean.types.input.FirewallOutboundRule[] = [];

    // Process inbound rules from config
    if (firewallConfig.inboundRules) {
      for (const rule of firewallConfig.inboundRules) {
        const inboundRule: digitalocean.types.input.FirewallInboundRule = {
          protocol: rule.protocol,
        };

        if (rule.ports && rule.ports !== 'all') {
          inboundRule.portRange = rule.ports;
        } else if (rule.ports === 'all') {
          inboundRule.portRange = '1-65535';
        }

        if (rule.sources) {
          inboundRule.sourceAddresses = rule.sources;
        }

        inboundRules.push(inboundRule);
      }
    }

    // Process outbound rules from config
    if (firewallConfig.outboundRules) {
      for (const rule of firewallConfig.outboundRules) {
        const outboundRule: digitalocean.types.input.FirewallOutboundRule = {
          protocol: rule.protocol,
        };

        if (rule.ports && rule.ports !== 'all') {
          outboundRule.portRange = rule.ports;
        } else if (rule.ports === 'all') {
          outboundRule.portRange = '1-65535';
        }

        if (rule.destinations) {
          outboundRule.destinationAddresses = rule.destinations;
        }

        outboundRules.push(outboundRule);
      }
    }

    return new digitalocean.Firewall(`${this.name}-firewall`, {
      name: `${this.name}-firewall`,
      dropletIds: resources.dropletIds,
      tags: resources.tags,
      inboundRules: inboundRules,
      outboundRules: outboundRules,
    });
  }

  public addDroplet(_dropletId: pulumi.Output<string>): void {
    // Note: This would require recreating the firewall in Pulumi
    // Consider using tags instead for dynamic association
  }

  public getId(): pulumi.Output<string> {
    return this.firewall.id;
  }
}

export function createFirewall(name: string, resources: FirewallResources): Firewall {
  return new Firewall(name, resources);
}

export function createDropletFirewall(
  name: string,
  dropletId: pulumi.Output<string>
): digitalocean.Firewall {
  return new digitalocean.Firewall(`${name}-droplet-firewall`, {
    name: `${name}-droplet-firewall`,
    dropletIds: [dropletId.apply(id => parseInt(id))],
    inboundRules: [
      {
        protocol: 'tcp',
        portRange: '22',
        sourceAddresses: ['0.0.0.0/0'],
      },
      {
        protocol: 'tcp',
        portRange: '2375',
        sourceAddresses: ['10.10.0.0/16'], // Only from VPC
      },
    ],
    outboundRules: [
      {
        protocol: 'tcp',
        portRange: 'all',
        destinationAddresses: ['0.0.0.0/0', '::/0'],
      },
      {
        protocol: 'udp',
        portRange: 'all',
        destinationAddresses: ['0.0.0.0/0', '::/0'],
      },
    ],
  });
}