export function lendingTestnetFixtures(env = process.env) {
  return new Set((env.FINTRUST_LENDING_TESTNET_FIXTURES ?? '').split(',')
    .map(key => key.trim()).filter(Boolean));
}
