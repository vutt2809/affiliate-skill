// Chép thành channels.local.mjs (file đó KHÔNG được commit) rồi điền id tài khoản Zernio của bạn.
// `node scripts/publish.mjs accounts` in sẵn từng dòng {platform, accountId, apiKeyEnv}.
export default {
  channels: [
    {
      id: 'vukaykhampha', // trùng id kênh trong channels.config.mjs
      accounts: [
        {platform: 'tiktok', accountId: '<id tài khoản Zernio>', apiKeyEnv: 'ZERNIO_API_KEY'},
      ],
    },
  ],
};
