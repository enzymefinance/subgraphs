import { Address, BigInt, Bytes, ethereum } from '@graphprotocol/graph-ts';
import {
  createGovernanceProposal,
  fillProposalQuorum,
  useGovernanceProposal,
  useVaultGovernance,
} from '../entities/VaultGovernance';
import { GovernanceVote } from '../generated/schema';
import {
  ProposalCanceled,
  ProposalCreated,
  ProposalExecuted,
  ProposalQueued,
  VoteCast,
  VoteCastWithParams,
} from '../generated/contracts/VaultGovernorEvents';

// OpenZeppelin GovernorCountingSimple's `support` values.
const AGAINST = 0;
const FOR = 1;
const ABSTAIN = 2;

export function handleProposalCreated(event: ProposalCreated): void {
  let governance = useVaultGovernance(event.address.toHex());
  let proposal = createGovernanceProposal(governance, event.params.proposalId, event);
  proposal.proposer = event.params.proposer;
  proposal.targets = changetype<Bytes[]>(event.params.targets);
  proposal.values = event.params.values;
  proposal.calldatas = event.params.calldatas;
  proposal.description = event.params.description;
  proposal.voteStart = event.params.voteStart;
  proposal.voteEnd = event.params.voteEnd;
  proposal.save();
}

export function handleVoteCast(event: VoteCast): void {
  let vote = recordVote(
    event,
    event.params.voter,
    event.params.proposalId,
    event.params.support,
    event.params.weight,
    event.params.reason,
  );
  vote.save();
}

export function handleVoteCastWithParams(event: VoteCastWithParams): void {
  let vote = recordVote(
    event,
    event.params.voter,
    event.params.proposalId,
    event.params.support,
    event.params.weight,
    event.params.reason,
  );
  vote.params = event.params.params;
  vote.save();
}

// The governor tallies exactly the weight it emits, so these running totals are
// what `proposalVotes` answers. An account can vote once, so each vote is a voter.
// Returns the vote unsaved, for the caller to add what only its event carries.
function recordVote(
  event: ethereum.Event,
  voter: Address,
  proposalId: BigInt,
  support: i32,
  weight: BigInt,
  reason: string,
): GovernanceVote {
  let governance = useVaultGovernance(event.address.toHex());
  let proposal = useGovernanceProposal(event.address, proposalId);
  if (support == FOR) {
    proposal.forVotes = proposal.forVotes.plus(weight);
  } else if (support == AGAINST) {
    proposal.againstVotes = proposal.againstVotes.plus(weight);
  } else if (support == ABSTAIN) {
    proposal.abstainVotes = proposal.abstainVotes.plus(weight);
  }
  proposal.votersCount = proposal.votersCount + 1;
  fillProposalQuorum(proposal, governance, event.block);
  proposal.save();

  let vote = new GovernanceVote(proposal.id + '-' + voter.toHex());
  vote.proposal = proposal.id;
  vote.voter = voter;
  vote.support = support;
  vote.weight = weight;
  vote.reason = reason;
  vote.timestamp = event.block.timestamp;
  vote.blockNumber = event.block.number;
  vote.transaction = event.transaction.hash;
  return vote;
}

export function handleProposalCanceled(event: ProposalCanceled): void {
  let governance = useVaultGovernance(event.address.toHex());
  let proposal = useGovernanceProposal(event.address, event.params.proposalId);
  proposal.canceled = true;
  proposal.canceledAt = event.block.timestamp;
  fillProposalQuorum(proposal, governance, event.block);
  proposal.save();
}

export function handleProposalQueued(event: ProposalQueued): void {
  let governance = useVaultGovernance(event.address.toHex());
  let proposal = useGovernanceProposal(event.address, event.params.proposalId);
  proposal.queued = true;
  proposal.queuedAt = event.block.timestamp;
  proposal.eta = event.params.etaSeconds;
  fillProposalQuorum(proposal, governance, event.block);
  proposal.save();
}

export function handleProposalExecuted(event: ProposalExecuted): void {
  let governance = useVaultGovernance(event.address.toHex());
  let proposal = useGovernanceProposal(event.address, event.params.proposalId);
  proposal.executed = true;
  proposal.executedAt = event.block.timestamp;
  fillProposalQuorum(proposal, governance, event.block);
  proposal.save();
}
