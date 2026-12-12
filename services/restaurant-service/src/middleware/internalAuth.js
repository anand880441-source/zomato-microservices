const internalAuth = (req, res, next) => {
  const expectedKey = process.env.INTERNAL_API_KEY;

  if (!expectedKey) {
    console.error("INTERNAL_API_KEY is not configured");

    return res.status(500).json({
      success: false,
      message: "Internal authentication is not configured.",
    });
  }

  if (req.headers["x-internal-api-key"] !== expectedKey) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized internal request.",
    });
  }

  next();
};

module.exports = internalAuth;
