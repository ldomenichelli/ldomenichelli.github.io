/** Shared navigation and results for the intrinsic-dimensionality notebook. */
export const ID_ALGORITHMS = Object.freeze([
  {
    key: 'mle', shortTitle: 'MLE', title: 'Levina–Bickel MLE',
    href: '/projects/intrinsic-dimensionality/mle/'
  },
  {
    key: 'ess', shortTitle: 'ESS', title: 'Expected simplex skewness',
    href: '/projects/intrinsic-dimensionality/ess/'
  },
  {
    key: 'twonn', shortTitle: 'TwoNN', title: 'Two nearest neighbours',
    href: '/projects/intrinsic-dimensionality/twonn/'
  },
  {
    key: 'correlation', shortTitle: 'Correlation', title: 'Correlation dimension',
    href: '/projects/intrinsic-dimensionality/correlation/'
  },
  {
    key: 'pca', shortTitle: 'PCA / PR', title: 'PCA participation ratio',
    href: '/projects/intrinsic-dimensionality/pca/'
  }
]);

export function buildAlgorithmSwitch(container, currentKey) {
  if (!container) return;
  container.replaceChildren();
  container.setAttribute('aria-label', 'Choose an estimator');
  for (const alg of [{ key: 'compare', shortTitle: 'Overview', href: '/projects/intrinsic-dimensionality/' }, ...ID_ALGORITHMS]) {
    const a = document.createElement('a');
    a.href = alg.href;
    a.textContent = alg.shortTitle;
    a.className = `id-method-link${alg.key === currentKey ? ' is-active' : ''}`;
    a.dataset.methodLink = alg.key;
    if (alg.key === currentKey) a.setAttribute('aria-current', 'page');
    container.appendChild(a);
  }
}

// The remaining estimates link to a derivation or a reference in the guide.
const inlineDerivations = new Set(['pooled', 'mom', 'tle']);
export const ID_COMPARISONS = [
  ['mle', 'MLE', 'Mean local log-spacing estimates', 'neighbours'],
  ['pooled', 'Pooled MLE', 'Harmonic mean of local MLEs', 'neighbours'],
  ['mom', 'MoM', 'Mean radius relative to the outer radius', 'neighbours'],
  ['tle', 'TLE', 'Moving centres with reflections', 'neighbours'],
  ['twonn', 'TwoNN', 'Trimmed distance-ratio regression', 'neighbours'],
  ['twonnMle', 'TwoNN likelihood', 'Untrimmed first two radii', 'neighbours'],
  ['gride', 'GRIDE', 'Likelihood at two neighbour ranks', 'neighbours'],
  ['mind', 'MiND_ML', 'Normalised minimum distance', 'neighbours'],
  ['mada', 'MADA', 'Mean local doubling estimates', 'neighbours'],
  ['mfsa', 'mFSA', 'Median local doubling estimate', 'neighbours'],
  ['ess', 'ESSa', 'Centred simplex geometry', 'angles'],
  ['abid', 'ABID', 'Squared cosines including self-pairs', 'angles'],
  ['rabid', 'RABID', 'Squared cosines between distinct directions', 'angles'],
  ['correlation', 'Correlation D₂', 'Pair counts across radii', 'scaling'],
  ['box', 'Box count D₀', 'Occupied cells across grid widths', 'scaling'],
  ['information', 'Information D₁', 'Entropy across grid widths', 'scaling'],
  ['mst', 'MST / PH₀', 'Tree length scaling with edge power ½', 'scaling'],
  ['localPca', 'Local PCA', 'Mean local 95% variance rank', 'spectra'],
  ['rank95', 'PCA 95%', 'Global 95% variance rank', 'spectra'],
  ['pca', 'PCA / PR', 'Global participation ratio', 'spectra'],
  ['effective', 'Effective rank', 'Entropy of covariance eigenvalues', 'spectra'],
  ['stable', 'Stable rank', 'Total variance divided by largest variance', 'spectra']
].map(([key, label, scope, family]) => {
  const page = ID_ALGORITHMS.find(algorithm => algorithm.key === key);
  const fragment = 'id-' + key.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  const target = inlineDerivations.has(key) ? 'math-' + key : fragment;
  return { key, label, scope, family, fragment, href: page?.href || '/projects/intrinsic-dimensionality/#' + target };
});
