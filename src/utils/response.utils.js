const paginate = (page, limit, defaultLimit = 20) => {
  const pageNum = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit) || defaultLimit));
  const skip = (pageNum - 1) * limitNum;
  return { skip, limit: limitNum, page: pageNum };
};

const paginatedResponse = (res, statusCode, data, total, page, limit) => {
  const totalPages = Math.ceil(total / limit);
  res.status(statusCode).json({
    status: 'success',
    results: data.length,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
    data,
  });
};

module.exports = { paginate, paginatedResponse };
