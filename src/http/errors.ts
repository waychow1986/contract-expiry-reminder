export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const notFoundContract = () => new ApiError(404, 'CONTRACT_NOT_FOUND', '该合同已不存在');
