export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const response = await fetch('https://api.github.com/repos/asabajumah/-aj-tv/releases?per_page=100', {
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }
    });
    if (!response.ok) throw new Error('Could not read AJ TV releases');
    const releases = await response.json();
    const isAjTvRelease = item => /^aj-tv-v\\d+\\.\\d+\\.\\d+\\.\\d+-build-\\d+$/i.test(item.tag_name || '');
    const apkName = name => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '') === 'ajtvapk';
    const candidates = releases.filter(item => isAjTvRelease(item) && (item.assets || []).some(asset => apkName(asset.name)));
    const buildCode = item => Number((item.body || '').match(/Build code:\\s*(\\d+)/i)?.[1] || 0);
    candidates.sort((a, b) => buildCode(b) - buildCode(a) || String(b.published_at || '').localeCompare(String(a.published_at || '')));
    const release = candidates[0];
    if (!release) return res.status(404).json({ error: 'No AJ TV APK release has been published yet.' });
    const asset = (release.assets || []).find(item => apkName(item.name));
    if (!asset) return res.status(404).json({ error: 'AJ TV APK is missing from the latest release.' });
    const latestBuild = buildCode(release);
    if (req.query?.download === '1') return res.redirect(302, asset.browser_download_url);
    return res.status(200).json({
      tag_name: release.tag_name,
      version: release.name || release.tag_name,
      build_code: latestBuild,
      latest_build: latestBuild,
      updated_at: release.published_at || release.created_at,
      downloads: asset.download_count || 0,
      size: asset.size,
      download_url: '/api/app-update?download=1',
      assets: [{ name: asset.name, size: asset.size }]
    });
  } catch (error) {
    console.error('AJ TV update service:', error);
    return res.status(502).json({ error: error.message || 'AJ TV update service unavailable.' });
  }
}
