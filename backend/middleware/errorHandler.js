function notFoundHandler(req, res) {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
  }
  return res.status(404).send('Resource not found');
}

function errorHandler(err, req, res, _next) {
  if (err.code === 'LIMIT_FILE_SIZE') {
    const msg = req.path && req.path.includes('/avatar')
      ? 'Profile image must be 5 MB or smaller.'
      : 'Uploaded file exceeds the 10 MB size limit.';
    return res.status(400).json({ error: msg });
  }
  if (err.message && (err.message.startsWith('Invalid file type') || err.message.startsWith('Invalid image') || err.message.startsWith('Unsupported image'))) {
    return res.status(400).json({ error: err.message });
  }
  if (err.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ error: 'A duplicate record already exists.' });
  }

  const status = err.statusCode || err.status || 500;
  if (status >= 500) {
    console.error('[Server Error]', err);
  }
  res.status(status).json({
    error: status >= 500 ? 'Internal server error. Please try again.' : err.message
  });
}

module.exports = { notFoundHandler, errorHandler };
