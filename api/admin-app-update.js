export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const response = await fetch('https://api.github.com/repos/asabajumah/-aj-tv/releases?per_page=100', {
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }
    });
    if (!response.ok) throw new Error('Could not read AJ TV Admin releases');
    const releases = await response.json();
    const release = releases.filter(item => /^aj-tv-admin-v\d+\.\d+\.\d+\.\d+-build-\d+$/i.test(item.tag_name || '') && (item.assets || []).some(asset => String(asset.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') === 'ajtvadminapk')).sort((a,b) => Number((b.body || '').match(/Build code:\s*(\d+)/i)?.[1] || 0) - Number((a.body || '').match(/Build code:\s*(\d+)/i)?.[1] || 0))[0];
    if (!release) return res.status(404).json({ error: 'No AJ TV Admin release has been published yet.' });
    const asset = (release.assets || []).find(item => String(item.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') === 'ajtvadminapk');
    if (!asset) return res.status(404).json({ error: 'Admin APK is missing from the latest release.' });
    if (req.query?.download === '1') {
      return res.redirect(302, asset.browser_download_url);
    }
    return res.status(200).json({
      tag_name: release.tag_name,
      version: release.name || release.tag_name,
      // Prefer Android's versionCode from the release notes; the tag suffix is the GitHub run number.
      build_code: Number((release.body || '').match(/Build code:\s*([0-9]+)/i)?.[1] || (release.tag_name || '').match(/-build-([0-9]+)$/i)?.[1] || 0),
      updated_at: release.published_at || release.created_at,
      downloads: asset.download_count || 0,
      size: asset.size,
      download_url: '/api/admin-app-update?download=1',
      assets: [{ name: asset.name, size: asset.size }]
    });
  } catch (error) {
    return res.status(502).json({ error: error.message || 'Admin update service unavailable.' });
  }
}
