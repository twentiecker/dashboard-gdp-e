export async function retryRegionalRequest(request, signal) {
  try {
    return await request();
  } catch (error) {
    const status = error.response?.status;
    const retryable =
      ["ECONNABORTED", "ETIMEDOUT", "ERR_NETWORK"].includes(error.code) ||
      status === 408 || status === 429 || status >= 500;
    if (!retryable || signal?.aborted) throw error;
    return request();
  }
}
