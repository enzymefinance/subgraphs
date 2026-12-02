import { logCritical, ZERO_ADDRESS, ZERO_BI } from '@enzymefinance/subgraph-utils';
import { Address, BigInt, ethereum } from '@graphprotocol/graph-ts';
import { ERC20Sdk } from '../generated/contracts/ERC20Sdk';
import { GovernanceSdk } from '../generated/contracts/GovernanceSdk';
import { GovernanceProposal, VaultGovernance } from '../generated/schema';
import { VaultGovernorDataSource } from '../generated/templates';

// Starts indexing the vault's governor, read from the inbox that created the
// vault. Does nothing for a vault the inbox gave no governor.
export function createVaultGovernance(inbox: Address, vault: Address): void {
  let inboxContract = GovernanceSdk.bind(inbox);
  let governor = inboxContract.try_fundToGovernance(vault);
  if (governor.reverted || governor.value.equals(ZERO_ADDRESS)) {
    return;
  }

  if (VaultGovernance.load(governor.value.toHex()) != null) {
    return;
  }

  let governance = new VaultGovernance(governor.value.toHex());
  governance.vault = vault.toHex();

  let lock = inboxContract.try_fundToLock(vault);
  if (!lock.reverted && lock.value.notEqual(ZERO_ADDRESS)) {
    governance.lock = lock.value;
  }

  let wrapper = inboxContract.try_fundToWrapper(vault);
  if (!wrapper.reverted && wrapper.value.notEqual(ZERO_ADDRESS)) {
    governance.wrapper = wrapper.value;
    let wrapperContract = ERC20Sdk.bind(wrapper.value);
    let symbol = wrapperContract.try_symbol();
    if (!symbol.reverted) {
      governance.wrapperSymbol = symbol.value;
    }
    let decimals = wrapperContract.try_decimals();
    if (!decimals.reverted) {
      governance.wrapperDecimals = decimals.value;
    }
  }

  governance.save();
  VaultGovernorDataSource.create(governor.value);
}

export function useVaultGovernance(id: string): VaultGovernance {
  let governance = VaultGovernance.load(id);
  if (governance == null) {
    logCritical('Failed to load vault governance {}.', [id]);
  }

  return governance as VaultGovernance;
}

export function governanceProposalId(governor: Address, proposalId: BigInt): string {
  return governor.toHex() + '-' + proposalId.toString();
}

export function useGovernanceProposal(governor: Address, proposalId: BigInt): GovernanceProposal {
  let id = governanceProposalId(governor, proposalId);
  let proposal = GovernanceProposal.load(id);
  if (proposal == null) {
    logCritical('Failed to load governance proposal {}.', [id]);
  }

  return proposal as GovernanceProposal;
}

export function createGovernanceProposal(
  governance: VaultGovernance,
  proposalId: BigInt,
  event: ethereum.Event,
): GovernanceProposal {
  let proposal = new GovernanceProposal(governanceProposalId(event.address, proposalId));
  proposal.governance = governance.id;
  proposal.vault = governance.vault;
  proposal.proposalId = proposalId;
  proposal.forVotes = ZERO_BI;
  proposal.againstVotes = ZERO_BI;
  proposal.abstainVotes = ZERO_BI;
  proposal.votersCount = 0;
  proposal.canceled = false;
  proposal.queued = false;
  proposal.executed = false;
  proposal.createdAt = event.block.timestamp;
  proposal.createdAtBlock = event.block.number;
  proposal.creationTransaction = event.transaction.hash;
  return proposal;
}

// The quorum, its share and the locked supply it is taken of are fixed once the
// snapshot block has passed (before it the governor and the lock revert), so the
// first event after it reads them and later events leave them alone. A read that
// fails stays null and the next event retries it.
export function fillProposalQuorum(proposal: GovernanceProposal, governance: VaultGovernance, block: ethereum.Block): void {
  if (proposal.quorum || block.number.le(proposal.voteStart)) {
    return;
  }

  let governor = GovernanceSdk.bind(Address.fromString(governance.id));
  let quorum = governor.try_quorum(proposal.voteStart);
  if (!quorum.reverted) {
    proposal.quorum = quorum.value;
  }

  if (!proposal.quorumNumerator) {
    let numerator = governor.try_quorumNumerator(proposal.voteStart);
    if (!numerator.reverted) {
      proposal.quorumNumerator = numerator.value;
    }
  }

  if (!proposal.quorumDenominator) {
    let denominator = governor.try_quorumDenominator();
    if (!denominator.reverted) {
      proposal.quorumDenominator = denominator.value;
    }
  }

  let lock = governance.lock;
  if (!proposal.lockedSupplyAtSnapshot && lock) {
    let supply = GovernanceSdk.bind(changetype<Address>(lock)).try_getPastTotalSupply(proposal.voteStart);
    if (!supply.reverted) {
      proposal.lockedSupplyAtSnapshot = supply.value;
    }
  }
}
