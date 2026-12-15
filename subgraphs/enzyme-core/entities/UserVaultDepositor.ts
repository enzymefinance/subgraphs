import { Address, BigInt, ethereum } from '@graphprotocol/graph-ts';
import { UserVaultDepositor, Vault } from '../generated/schema';

// Record a deposit by `user` into `vault`. The vault's depositor count moves
// only the first time this (vault, user) deposits, and never moves back. The
// caller saves `vault`.
export function trackUserVaultDepositor(user: Address, vault: Vault, event: ethereum.Event): void {
  let id = vault.id + '-' + user.toHex();
  let depositor = UserVaultDepositor.load(id);

  if (depositor == null) {
    depositor = new UserVaultDepositor(id);
    depositor.vault = vault.id;
    depositor.user = user;
    depositor.firstDepositBlock = event.block.number;

    vault.userDepositorCount = vault.userDepositorCount.plus(BigInt.fromI32(1));
  }

  depositor.lastUpdatedBlock = event.block.number;
  depositor.save();
}
