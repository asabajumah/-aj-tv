import { getVercelOidcToken } from '@vercel/oidc';
import { ExternalAccountClient } from 'google-auth-library';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error('Missing server configuration: ' + name);
  return value;
}

async function googleAccessToken() {
  const projectNumber = required('GOOGLE_CLOUD_PROJECT_NUMBER');
  const poolId = required('GOOGLE_WIF_POOL_ID');
  const providerId = required('GOOGLE_WIF_PROVIDER_ID');
  const serviceAccount = required('GOOGLE_SERVICE_ACCOUNT_EMAIL');
  const audience = `//iam.googleapis.com/projects/${projectNumber}/locations/global/workloadIdentityPools/${poolId}/providers/${providerId}`;
  const auth = ExternalAccountClient.fromJSON({
    type: 'external_account',
    audience,
    subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
    token_url: 'https://sts.googleapis.com/v1/token',
    service_account_impersonation_url:
      `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${serviceAccount}:generateAccessToken`,
    subject_token_supplier: { getSubjectToken: () => getVercelOidcToken() },
  });
  if (!auth) throw new Error('Google Workload Identity Federation could not be initialized.');
  const result = await auth.getAccessToken();
  const token = typeof result === 'string' ? result : result?.token;
  if (!token) throw new Error('Google did not issue an access token.');
  return token;
}

async function sendWithAccessToken(accessToken, projectId, token, payload) {
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: {
          title: String(payload.title || 'AJ TV').slice(0, 100),
          body: String(payload.body || '').slice(0, 240),
          ...(payload.image ? { image: String(payload.image).slice(0, 2048) } : {}),
        },
        data: { url: String(payload.url || '/') },
        android: {
          priority: 'HIGH',
          notification: { channel_id: 'ajtv_updates', icon: 'ic_launcher', sound: 'default' },
        },
      },
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.error?.message || 'Firebase Cloud Messaging request failed.');
    error.status = response.status;
    error.fcmCode = data?.error?.details?.find(x => x.errorCode)?.errorCode || data?.error?.status || '';
    throw error;
  }
  return data;
}

export async function sendFcmToTokens(rows, payload) {
  if (!rows.length) return { sent: 0, failed: 0, invalidIds: [], authError: null };
  const projectId = required('GOOGLE_CLOUD_PROJECT_ID');
  // Obtain one short-lived token for this batch instead of one token per device.
  const accessToken = await googleAccessToken();
  let sent = 0;
  let failed = 0;
  const invalidIds = [];
  let authError = null;
  for (let offset = 0; offset < rows.length; offset += 10) {
    const batch = rows.slice(offset, offset + 10);
    await Promise.all(batch.map(async row => {
      try {
        await sendWithAccessToken(accessToken, projectId, row.token, payload);
        sent += 1;
      } catch (error) {
        failed += 1;
        if (error.status === 401 || error.status === 403) authError = error.message;
        if (error.fcmCode === 'UNREGISTERED' || error.fcmCode === 'INVALID_ARGUMENT') invalidIds.push(row.id);
      }
    }));
  }
  return { sent, failed, invalidIds, authError };
}
