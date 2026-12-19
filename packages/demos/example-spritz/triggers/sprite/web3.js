/**
 * Example EIP-712 typed-data signing trigger using the standard EIP-1193 `window.ethereum` provider.
 * @param {any} _this - Trigger host sprite/context.
 * @returns {Promise<{ ok: boolean, account?: string, signature?: string, error?: string }>}
 */
export default async function signQuestItemTrigger(_this) {
  if (typeof window === 'undefined' || !window.ethereum?.request) {
    return { ok: false, error: 'No EIP-1193 wallet provider (window.ethereum) available.' };
  }
  const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
  const account = accounts?.[0];
  if (!account) {
    return { ok: false, error: 'No account authorized.' };
  }
  const typedData = {
    domain: {
      chainId: 1,
      name: 'PixoSpritz',
      verifyingContract: '0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC',
      version: '1',
    },
    message: {
      game: 'Example',
      contents: 'Quest Item',
      from: {
        sprite: 'air-knight',
        wallet: '0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826',
      },
      to: {
        sprite: 'avatar',
        wallet: account,
      },
    },
    primaryType: 'Item',
    types: {
      EIP712Domain: [
        { name: 'name', type: 'string' },
        { name: 'version', type: 'string' },
        { name: 'chainId', type: 'uint256' },
        { name: 'verifyingContract', type: 'address' },
      ],
      Item: [
        { name: 'game', type: 'string' },
        { name: 'contents', type: 'string' },
        { name: 'from', type: 'Person' },
        { name: 'to', type: 'Person' },
      ],
      Person: [
        { name: 'sprite', type: 'string' },
        { name: 'wallet', type: 'address' },
      ],
    },
  };

  try {
    const signature = await window.ethereum.request({
      method: 'eth_signTypedData_v4',
      params: [account, JSON.stringify(typedData)],
    });
    return { ok: true, account, signature };
  } catch (err) {
    return { ok: false, error: err?.message || 'Signature request rejected.' };
  }
}
