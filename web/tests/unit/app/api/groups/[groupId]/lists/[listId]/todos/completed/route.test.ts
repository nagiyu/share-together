/**
 * @jest-environment node
 */

const mockNextResponseJson = jest.fn((body: unknown, init?: { status?: number }) => ({
  status: init?.status ?? 200,
  json: async () => body,
}));

jest.mock('next/server', () => ({
  NextResponse: class MockNextResponse {
    public status: number;
    private body: unknown;

    constructor(body: unknown, init?: { status?: number }) {
      this.status = init?.status ?? 200;
      this.body = body;
    }

    public json = async (): Promise<unknown> => this.body;

    public static json = mockNextResponseJson;
  },
}));

jest.mock('@/lib/auth/session', () => ({
  getSessionOrUnauthorized: jest.fn(),
}));

jest.mock('@nagiyu/aws', () => ({
  ...jest.requireActual('@nagiyu/aws'),
  getDynamoDBDocumentClient: jest.fn(),
  reportErrorEvent: jest.fn().mockResolvedValue(null),
}));

jest.mock('@nagiyu/share-together-core', () => ({
  DynamoDBListRepository: jest.fn(),
  createListRepository: jest.fn(),
  DynamoDBMembershipRepository: jest.fn(),
  createMembershipRepository: jest.fn(),
  DynamoDBTodoRepository: jest.fn(),
  createTodoRepository: jest.fn(),
  TodoService: jest.fn(),
}));

import {
  DynamoDBListRepository,
  DynamoDBMembershipRepository,
  DynamoDBTodoRepository,
  TodoService,
} from '@nagiyu/share-together-core';
import { DELETE } from '@/app/api/groups/[groupId]/lists/[listId]/todos/completed/route';
import { getSessionOrUnauthorized } from '@/lib/auth/session';
import { EntityNotFoundError, getDynamoDBDocumentClient } from '@nagiyu/aws';
import { InvalidInputError } from '@nagiyu/common';

const mockGetSessionOrUnauthorized = getSessionOrUnauthorized as jest.MockedFunction<
  typeof getSessionOrUnauthorized
>;
const mockGetDynamoDBDocumentClient = getDynamoDBDocumentClient as jest.MockedFunction<
  typeof getDynamoDBDocumentClient
>;
const mockDynamoDBListRepository = DynamoDBListRepository as jest.MockedClass<
  typeof DynamoDBListRepository
>;
(
  jest.requireMock('@nagiyu/share-together-core') as { createListRepository: jest.Mock }
).createListRepository.mockImplementation((...args: unknown[]) =>
  mockDynamoDBListRepository(...args)
);
const mockDynamoDBMembershipRepository = DynamoDBMembershipRepository as jest.MockedClass<
  typeof DynamoDBMembershipRepository
>;
(
  jest.requireMock('@nagiyu/share-together-core') as { createMembershipRepository: jest.Mock }
).createMembershipRepository.mockImplementation((...args: unknown[]) =>
  mockDynamoDBMembershipRepository(...args)
);
const mockDynamoDBTodoRepository = DynamoDBTodoRepository as jest.MockedClass<
  typeof DynamoDBTodoRepository
>;
(
  jest.requireMock('@nagiyu/share-together-core') as { createTodoRepository: jest.Mock }
).createTodoRepository.mockImplementation((...args: unknown[]) =>
  mockDynamoDBTodoRepository(...args)
);
const mockTodoService = TodoService as jest.MockedClass<typeof TodoService>;
type SessionOrErrorResponse = Awaited<ReturnType<typeof getSessionOrUnauthorized>>;

describe('/api/groups/[groupId]/lists/[listId]/todos/completed route', () => {
  const mockGetMembershipById = jest.fn();
  const mockGetGroupListById = jest.fn();
  const mockDeleteCompletedTodos = jest.fn();

  const createContext = (
    groupId = 'group-1',
    listId = 'list-1'
  ): { params: Promise<{ groupId: string; listId: string }> } => ({
    params: Promise.resolve({ groupId, listId }),
  });

  beforeEach(() => {
    process.env.DYNAMODB_TABLE_NAME = 'test-share-together-main';
    mockGetDynamoDBDocumentClient.mockReturnValue({ send: jest.fn() } as ReturnType<
      typeof getDynamoDBDocumentClient
    >);
    mockDynamoDBMembershipRepository.mockImplementation(
      () =>
        ({
          getById: mockGetMembershipById,
        }) as InstanceType<typeof DynamoDBMembershipRepository>
    );
    mockDynamoDBListRepository.mockImplementation(
      () =>
        ({
          getGroupListById: mockGetGroupListById,
        }) as InstanceType<typeof DynamoDBListRepository>
    );
    mockDynamoDBTodoRepository.mockImplementation(
      () => ({}) as InstanceType<typeof DynamoDBTodoRepository>
    );
    mockTodoService.mockImplementation(
      () =>
        ({
          deleteCompletedTodos: mockDeleteCompletedTodos,
        }) as unknown as InstanceType<typeof TodoService>
    );
    mockGetSessionOrUnauthorized.mockResolvedValue({
      user: { id: 'user-1' },
    } as SessionOrErrorResponse);
    mockGetMembershipById.mockResolvedValue({
      groupId: 'group-1',
      userId: 'user-1',
      status: 'ACCEPTED',
    });
    mockGetGroupListById.mockResolvedValue({
      listId: 'list-1',
      groupId: 'group-1',
      name: '共有リスト',
      createdBy: 'user-2',
      createdAt: 1767225600000,
      updatedAt: 1767225600000,
    });
  });

  afterEach(() => {
    delete process.env.DYNAMODB_TABLE_NAME;
    jest.clearAllMocks();
    // 500 の経路で黙らせた console.error を、後続のテストへ持ち越さない
    jest.restoreAllMocks();
  });

  it('DELETE: 承認済みメンバーなら完了済みの ToDo を削除して件数を返す', async () => {
    mockDeleteCompletedTodos.mockResolvedValue(3);

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: { deletedCount: 3 } });
    expect(mockGetGroupListById).toHaveBeenCalledWith('group-1', 'list-1');
    expect(mockDeleteCompletedTodos).toHaveBeenCalledWith('list-1');
  });

  it('DELETE: 完了済みが 0 件でも 200 で 0 を返す', async () => {
    mockDeleteCompletedTodos.mockResolvedValue(0);

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: { deletedCount: 0 } });
  });

  it('DELETE: 非メンバーの場合は403レスポンスを返す', async () => {
    mockGetMembershipById.mockResolvedValue(null);

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: 'FORBIDDEN',
      message: 'この操作を実行する権限がありません',
    });
    expect(mockDeleteCompletedTodos).not.toHaveBeenCalled();
  });

  it('DELETE: 共有リストが存在しない場合は404レスポンスを返す', async () => {
    mockGetGroupListById.mockResolvedValue(null);

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(404);
    expect(mockDeleteCompletedTodos).not.toHaveBeenCalled();
  });

  it('DELETE: EntityNotFoundError の場合は404を返す', async () => {
    mockDeleteCompletedTodos.mockRejectedValue(new EntityNotFoundError('TodoItem', 'list-1'));

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(404);
  });

  it('DELETE: InvalidInputError の場合は400を返す', async () => {
    mockDeleteCompletedTodos.mockRejectedValue(new InvalidInputError('リストIDは必須です'));

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(400);
  });

  it('DELETE: 想定外の Error は500を返す', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockDeleteCompletedTodos.mockRejectedValue(new Error('ToDoが見つかりません'));

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(500);
  });
});
