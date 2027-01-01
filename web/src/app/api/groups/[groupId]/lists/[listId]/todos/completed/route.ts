import { TodoService } from '@nagiyu/share-together-core';
import { withApiErrorReporting } from '@/lib/api-error-reporting';
import { NextResponse } from 'next/server';
import { EntityNotFoundError } from '@nagiyu/aws';
import { InvalidInputError } from '@nagiyu/common';
import type { DeletedCompletedTodosResponse } from '@/types';
import { getAuthorizedGroupContext } from '@/lib/api/authorization';
import { createListRepository, createTodoRepository } from '@nagiyu/share-together-core';
import { createValidationErrorResponse, createNotFoundErrorResponse } from '@/lib/api/responses';

interface CompletedTodosRouteParams {
  groupId: string;
  listId: string;
}

interface RouteParams {
  params: Promise<CompletedTodosRouteParams>;
}

export const DELETE = withApiErrorReporting(
  'Web API: グループ共有の完了済みToDo一括削除エラー',
  async (_request: Request, { params }: RouteParams): Promise<NextResponse> => {
    try {
      const contextOrResponse = await getAuthorizedGroupContext(params);
      if ('status' in contextOrResponse) {
        return contextOrResponse;
      }

      const { groupId, listId, docClient, tableName } = contextOrResponse;
      const listRepository = createListRepository(docClient, tableName);
      const todoService = new TodoService(createTodoRepository(docClient, tableName));

      const existingList = await listRepository.getGroupListById(groupId, listId);
      if (!existingList) {
        return createNotFoundErrorResponse();
      }

      const deletedCount = await todoService.deleteCompletedTodos(listId);
      const response: DeletedCompletedTodosResponse = {
        data: { deletedCount },
      };

      return NextResponse.json(response);
    } catch (error) {
      if (error instanceof InvalidInputError) {
        return createValidationErrorResponse();
      }
      if (error instanceof EntityNotFoundError) {
        return createNotFoundErrorResponse();
      }

      throw error;
    }
  }
);
