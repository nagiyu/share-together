import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { TodoList } from '@/components/TodoList';

describe('TodoList', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: originalFetch,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: originalFetch,
    });
  });

  it('ローディング中は空表示で、取得後に API の ToDo を表示する', async () => {
    let resolveFetch: ((value: Response) => void) | undefined;
    const fetchMock = jest.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: fetchMock,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: fetchMock,
    });

    render(<TodoList listId="api-list" />);

    expect(screen.getByRole('heading', { name: 'ToDo' })).toBeInTheDocument();
    expect(screen.queryByText('牛乳を買う')).not.toBeInTheDocument();
    expect(screen.queryByText('API ToDo')).not.toBeInTheDocument();

    resolveFetch?.({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          todos: [{ todoId: 'api-todo-1', title: 'API ToDo', isCompleted: false }],
        },
      }),
    } as Response);

    await waitFor(() => {
      expect(screen.getByText('API ToDo')).toBeInTheDocument();
    });
  });

  it('ToDo 一覧を API から取得する', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          todos: [{ todoId: 'api-todo-1', title: 'API ToDo', isCompleted: false }],
        },
      }),
    } as Response);
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: fetchMock,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: fetchMock,
    });

    render(<TodoList listId="api-list" />);

    await waitFor(() => {
      expect(screen.getByText('API ToDo')).toBeInTheDocument();
    });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/lists/api-list/todos',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });

  it('scope=group の場合はグループ ToDo API から取得する', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          todos: [{ todoId: 'group-todo-1', title: 'グループAPI ToDo', isCompleted: false }],
        },
      }),
    } as Response);
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: fetchMock,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: fetchMock,
    });

    render(<TodoList scope="group" groupId="group-1" listId="list-1" />);

    await waitFor(() => {
      expect(screen.getByText('グループAPI ToDo')).toBeInTheDocument();
    });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/groups/group-1/lists/list-1/todos',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });

  it('scope=group かつ groupId 未指定の場合は API 呼び出しを行わない', () => {
    const fetchMock = jest.fn();
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: fetchMock,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: fetchMock,
    });

    render(<TodoList scope="group" listId="list-1" />);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('listId 未指定の場合は API 呼び出しを行わない', () => {
    const fetchMock = jest.fn();
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: fetchMock,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: fetchMock,
    });

    render(<TodoList />);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ToDo 追加時に API を呼び出す', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            todos: [],
          },
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          data: {
            todoId: 'api-todo-2',
            title: 'APIで追加したToDo',
            isCompleted: false,
          },
        }),
      } as Response);
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: fetchMock,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: fetchMock,
    });

    render(<TodoList listId="api-list" />);

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/api/lists/api-list/todos',
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    fireEvent.change(screen.getByRole('textbox', { name: 'タイトル' }), {
      target: { value: 'APIで追加したToDo' },
    });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith('/api/lists/api-list/todos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'APIで追加したToDo' }),
      });
    });
    expect(screen.getByText('APIで追加したToDo')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'タイトル' })).toHaveValue('');
    });
  });

  it('ToDo 追加失敗時は Snackbar で通知し、入力を残す', async () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: { todos: [] } }),
      } as Response)
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({}),
      } as Response);
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: fetchMock,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: fetchMock,
    });

    render(<TodoList listId="api-list" />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const input = screen.getByRole('textbox', { name: 'タイトル' });
    fireEvent.change(input, { target: { value: '失敗するToDo' } });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));

    await waitFor(() => {
      expect(screen.getByText('ToDoの追加に失敗しました。')).toBeInTheDocument();
    });
    expect(input).toHaveValue('失敗するToDo');
    consoleErrorSpy.mockRestore();
  });

  it('ネットワークエラーで ToDo 追加に失敗した場合も入力を残す', async () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: { todos: [] } }),
      } as Response)
      .mockRejectedValueOnce(new Error('network'));
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: fetchMock,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: fetchMock,
    });

    render(<TodoList listId="api-list" />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const input = screen.getByRole('textbox', { name: 'タイトル' });
    fireEvent.change(input, { target: { value: '通信失敗ToDo' } });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));

    await waitFor(() => {
      expect(screen.getByText('ToDoの追加に失敗しました。')).toBeInTheDocument();
    });
    expect(input).toHaveValue('通信失敗ToDo');
    consoleErrorSpy.mockRestore();
  });

  it('ToDo 削除成功後に一覧へ反映する', async () => {
    let resolveDeleteRequest: ((value: Response) => void) | undefined;
    const deleteRequestPromise = new Promise<Response>((resolve) => {
      resolveDeleteRequest = resolve;
    });
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            todos: [
              { todoId: 'api-todo-1', title: 'API ToDo 1', isCompleted: false },
              { todoId: 'api-todo-2', title: 'API ToDo 2', isCompleted: false },
            ],
          },
        }),
      } as Response)
      .mockImplementationOnce(() => deleteRequestPromise)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            todos: [{ todoId: 'api-todo-2', title: 'API ToDo 2', isCompleted: false }],
          },
        }),
      } as Response);
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: fetchMock,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: fetchMock,
    });

    render(<TodoList listId="api-list" />);

    await waitFor(() => {
      expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole('button', { name: '削除' })[0]);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '削除' }));

    resolveDeleteRequest?.({ ok: true, status: 204 } as Response);

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith('/api/lists/api-list/todos/api-todo-1', {
        method: 'DELETE',
      });
    });
    await waitFor(() => {
      expect(screen.queryByText('API ToDo 1')).not.toBeInTheDocument();
    });
    expect(screen.getByText('API ToDo 2')).toBeInTheDocument();
  });

  it('削除の確定を 2 回押しても DELETE は 1 回だけ送り、処理中はダイアログのボタンを無効にする', async () => {
    let resolveDeleteRequest: ((value: Response) => void) | undefined;
    const deleteRequestPromise = new Promise<Response>((resolve) => {
      resolveDeleteRequest = resolve;
    });
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            todos: [{ todoId: 'api-todo-1', title: 'API ToDo 1', isCompleted: false }],
          },
        }),
      } as Response)
      .mockImplementationOnce(() => deleteRequestPromise)
      .mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ data: { todos: [] } }),
      } as Response);
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: fetchMock,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: fetchMock,
    });

    render(<TodoList listId="api-list" />);

    await waitFor(() => {
      expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '削除' }));
    const dialog = screen.getByRole('dialog');
    const confirmButton = within(dialog).getByRole('button', { name: '削除' });
    fireEvent.click(confirmButton);
    fireEvent.click(confirmButton);

    const deleteCalls = () =>
      fetchMock.mock.calls.filter(
        ([, init]) => (init as RequestInit | undefined)?.method === 'DELETE'
      );
    expect(deleteCalls()).toHaveLength(1);
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled();
    });

    resolveDeleteRequest?.({ ok: true, status: 204 } as Response);

    await waitFor(() => {
      expect(screen.getByText('ToDoを削除しました。')).toBeInTheDocument();
    });
    expect(screen.queryByText('ToDoの削除に失敗しました。')).not.toBeInTheDocument();
    expect(deleteCalls()).toHaveLength(1);
  });

  it('ToDo 編集時に API を呼び出す', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            todos: [{ todoId: 'api-todo-1', title: '編集前タイトル', isCompleted: false }],
          },
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            todoId: 'api-todo-1',
            title: '編集後タイトル',
            isCompleted: false,
          },
        }),
      } as Response);
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: fetchMock,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: fetchMock,
    });

    render(<TodoList listId="api-list" />);

    await waitFor(() => {
      expect(screen.getByText('編集前タイトル')).toBeInTheDocument();
    });

    const todoRow = screen.getByText('編集前タイトル').closest('li');
    expect(todoRow).not.toBeNull();
    fireEvent.click(within(todoRow!).getByRole('button', { name: '編集' }));
    fireEvent.change(within(todoRow!).getByRole('textbox', { name: 'タイトルを編集' }), {
      target: { value: '編集後タイトル' },
    });
    fireEvent.click(within(todoRow!).getByRole('button', { name: '保存' }));

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith('/api/lists/api-list/todos/api-todo-1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: '編集後タイトル' }),
      });
    });
    await waitFor(() => {
      expect(screen.getByText('編集後タイトル')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText('ToDoを更新しました。')).toBeInTheDocument();
    });
  });

  it('ToDo 削除失敗時に一覧を変更しない', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            todos: [
              { todoId: 'api-todo-1', title: 'API ToDo 1', isCompleted: false },
              { todoId: 'api-todo-2', title: 'API ToDo 2', isCompleted: false },
            ],
          },
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
      } as Response);
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: fetchMock,
    });
    Object.defineProperty(window, 'fetch', {
      writable: true,
      value: fetchMock,
    });

    render(<TodoList listId="api-list" />);

    await waitFor(() => {
      expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole('button', { name: '削除' })[0]);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '削除' }));

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith('/api/lists/api-list/todos/api-todo-1', {
        method: 'DELETE',
      });
    });
    expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
    expect(screen.getByText('API ToDo 2')).toBeInTheDocument();
  });

  describe('完了済みの一括削除', () => {
    const mockFetch = (fetchMock: jest.Mock) => {
      Object.defineProperty(globalThis, 'fetch', { writable: true, value: fetchMock });
      Object.defineProperty(window, 'fetch', { writable: true, value: fetchMock });
    };
    const todosResponse = (
      todos: Array<{ todoId: string; title: string; isCompleted: boolean }>
    ): Response =>
      ({
        ok: true,
        status: 200,
        json: async () => ({ data: { todos } }),
      }) as Response;
    const mixedTodos = [
      { todoId: 'todo-1', title: '未完了 ToDo', isCompleted: false },
      { todoId: 'todo-2', title: '完了 ToDo 1', isCompleted: true },
      { todoId: 'todo-3', title: '完了 ToDo 2', isCompleted: true },
    ];
    let consoleErrorSpy: jest.SpyInstance;

    beforeEach(() => {
      consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      consoleErrorSpy.mockRestore();
    });

    it('完了済みが 0 件のときはボタンを無効にする', async () => {
      mockFetch(
        jest
          .fn()
          .mockResolvedValue(
            todosResponse([{ todoId: 'todo-1', title: '未完了 ToDo', isCompleted: false }])
          )
      );

      render(<TodoList listId="api-list" />);

      expect(await screen.findByText('未完了 ToDo')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '完了済みを削除' })).toBeDisabled();
    });

    it('件数を確認してから個人リストの完了済みを削除し、一覧を読み直す', async () => {
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce(todosResponse(mixedTodos))
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ data: { deletedCount: 2 } }),
        } as Response)
        .mockResolvedValueOnce(todosResponse([mixedTodos[0]]));
      mockFetch(fetchMock);

      render(<TodoList listId="api-list" />);

      expect(await screen.findByText('完了 ToDo 1')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '完了済みを削除' }));
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('完了済みのToDo 2件を削除しますか？')).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole('button', { name: '削除' }));

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith('/api/lists/api-list/todos/completed', {
          method: 'DELETE',
        });
      });
      await waitFor(() => {
        expect(screen.queryByText('完了 ToDo 1')).not.toBeInTheDocument();
      });
      expect(screen.getByText('未完了 ToDo')).toBeInTheDocument();
      expect(screen.getByText('完了済みのToDoを削除しました。')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it('確定を 2 回押しても一括削除は 1 回だけ送り、処理中は確認を閉じられない', async () => {
      let resolveDeleteRequest: ((value: Response) => void) | undefined;
      const deleteRequestPromise = new Promise<Response>((resolve) => {
        resolveDeleteRequest = resolve;
      });
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce(todosResponse(mixedTodos))
        .mockImplementationOnce(() => deleteRequestPromise)
        .mockResolvedValue(todosResponse([mixedTodos[0]]));
      mockFetch(fetchMock);

      render(<TodoList listId="api-list" />);

      expect(await screen.findByText('完了 ToDo 1')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '完了済みを削除' }));
      const dialog = screen.getByRole('dialog');
      const confirmButton = within(dialog).getByRole('button', { name: '削除' });
      fireEvent.click(confirmButton);
      fireEvent.click(confirmButton);

      const deleteCalls = () =>
        fetchMock.mock.calls.filter(
          ([, init]) => (init as RequestInit | undefined)?.method === 'DELETE'
        );
      expect(deleteCalls()).toHaveLength(1);
      await waitFor(() => {
        expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeDisabled();
      });

      resolveDeleteRequest?.({
        ok: true,
        status: 200,
        json: async () => ({ data: { deletedCount: 2 } }),
      } as Response);

      await waitFor(() => {
        expect(screen.getByText('完了済みのToDoを削除しました。')).toBeInTheDocument();
      });
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(deleteCalls()).toHaveLength(1);
    });

    it('共有リストではグループ配下の API を呼ぶ', async () => {
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce(todosResponse(mixedTodos))
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ data: { deletedCount: 2 } }),
        } as Response)
        .mockResolvedValueOnce(todosResponse([mixedTodos[0]]));
      mockFetch(fetchMock);

      render(<TodoList scope="group" groupId="group-1" listId="list-1" />);

      expect(await screen.findByText('完了 ToDo 1')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '完了済みを削除' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '削除' }));

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith('/api/groups/group-1/lists/list-1/todos/completed', {
          method: 'DELETE',
        });
      });
      expect(await screen.findByText('完了済みのToDoを削除しました。')).toBeInTheDocument();
    });

    it('キャンセルすると API を呼ばない', async () => {
      const fetchMock = jest.fn().mockResolvedValue(todosResponse(mixedTodos));
      mockFetch(fetchMock);

      render(<TodoList listId="api-list" />);

      expect(await screen.findByText('完了 ToDo 1')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '完了済みを削除' }));
      fireEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'キャンセル' })
      );

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('失敗したときは Snackbar で通知し、一覧を変更しない', async () => {
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce(todosResponse(mixedTodos))
        .mockResolvedValueOnce({ ok: false, status: 500 } as Response);
      mockFetch(fetchMock);

      render(<TodoList listId="api-list" />);

      expect(await screen.findByText('完了 ToDo 1')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '完了済みを削除' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '削除' }));

      expect(await screen.findByText('完了済みのToDoの削除に失敗しました。')).toBeInTheDocument();
      expect(screen.getByText('完了 ToDo 1')).toBeInTheDocument();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '完了済みToDo一括削除 API の実行に失敗しました',
        expect.objectContaining({ listId: 'api-list' })
      );
    });
  });

  describe('完了の切り替え', () => {
    const mockFetch = (fetchMock: jest.Mock) => {
      Object.defineProperty(globalThis, 'fetch', { writable: true, value: fetchMock });
      Object.defineProperty(window, 'fetch', { writable: true, value: fetchMock });
    };
    const listResponse = {
      ok: true,
      status: 200,
      json: async () => ({
        data: { todos: [{ todoId: 'api-todo-1', title: 'API ToDo 1', isCompleted: false }] },
      }),
    } as Response;
    const todoResponse = (isCompleted: boolean) =>
      ({
        ok: true,
        status: 200,
        json: async () => ({
          data: { todoId: 'api-todo-1', title: 'API ToDo 1', isCompleted },
        }),
      }) as Response;
    const putBodies = (fetchMock: jest.Mock) =>
      fetchMock.mock.calls
        .filter(([, init]) => (init as RequestInit | undefined)?.method === 'PUT')
        .map(([, init]) => (init as RequestInit).body);
    const getCheckbox = () => screen.getByRole('checkbox', { name: 'API ToDo 1の完了チェック' });

    it('押したときに、応答を待たずにチェックを切り替える', async () => {
      let resolvePut: ((value: Response) => void) | undefined;
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce(listResponse)
        .mockImplementationOnce(
          () =>
            new Promise<Response>((resolve) => {
              resolvePut = resolve;
            })
        );
      mockFetch(fetchMock);

      render(<TodoList listId="api-list" />);
      await waitFor(() => {
        expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
      });

      fireEvent.click(getCheckbox());

      expect(getCheckbox()).toBeChecked();
      await waitFor(() => {
        expect(putBodies(fetchMock)).toEqual([JSON.stringify({ isCompleted: true })]);
      });
      resolvePut?.(todoResponse(true));
      await waitFor(() => {
        expect(getCheckbox()).toBeChecked();
      });
    });

    it('応答の前にもう一度押すと、未完了に戻し、押した順に 1 つずつ送る', async () => {
      const resolvers: Array<(value: Response) => void> = [];
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce(listResponse)
        .mockImplementation(
          () =>
            new Promise<Response>((resolve) => {
              resolvers.push(resolve);
            })
        );
      mockFetch(fetchMock);

      render(<TodoList listId="api-list" />);
      await waitFor(() => {
        expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
      });

      fireEvent.click(getCheckbox());
      fireEvent.click(getCheckbox());

      expect(getCheckbox()).not.toBeChecked();
      await waitFor(() => {
        expect(putBodies(fetchMock)).toHaveLength(1);
      });
      // 1 つ目の応答が返るまで、2 つ目は送らない
      expect(putBodies(fetchMock)).toEqual([JSON.stringify({ isCompleted: true })]);

      resolvers[0]?.(todoResponse(true));
      await waitFor(() => {
        expect(putBodies(fetchMock)).toHaveLength(2);
      });
      expect(putBodies(fetchMock)[1]).toBe(JSON.stringify({ isCompleted: false }));
      // 後に押した分を待っている間は、1 つ目の応答で画面を戻さない
      expect(getCheckbox()).not.toBeChecked();

      resolvers[1]?.(todoResponse(false));
      await waitFor(() => {
        expect(getCheckbox()).not.toBeChecked();
      });
    });

    it('最後の送信が失敗したときは、サーバーで最後に確かめた値に戻す', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const resolvers: Array<(value: Response) => void> = [];
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce(listResponse)
        .mockImplementation(
          () =>
            new Promise<Response>((resolve) => {
              resolvers.push(resolve);
            })
        );
      mockFetch(fetchMock);

      render(<TodoList listId="api-list" />);
      await waitFor(() => {
        expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
      });

      fireEvent.click(getCheckbox());
      fireEvent.click(getCheckbox());
      await waitFor(() => {
        expect(resolvers).toHaveLength(1);
      });
      resolvers[0]?.(todoResponse(true));
      await waitFor(() => {
        expect(resolvers).toHaveLength(2);
      });
      resolvers[1]?.({ ok: false, status: 500 } as Response);

      await waitFor(() => {
        expect(screen.getByText('ToDoの更新に失敗しました。')).toBeInTheDocument();
      });
      expect(getCheckbox()).toBeChecked();
      consoleErrorSpy.mockRestore();
    });

    it('途中の送信が失敗しても、後に押した分を送り、その応答を画面に出す', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const resolvers: Array<(value: Response) => void> = [];
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce(listResponse)
        .mockImplementation(
          () =>
            new Promise<Response>((resolve) => {
              resolvers.push(resolve);
            })
        );
      mockFetch(fetchMock);

      render(<TodoList listId="api-list" />);
      await waitFor(() => {
        expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
      });

      fireEvent.click(getCheckbox());
      fireEvent.click(getCheckbox());
      fireEvent.click(getCheckbox());
      expect(getCheckbox()).toBeChecked();

      await waitFor(() => {
        expect(resolvers).toHaveLength(1);
      });
      resolvers[0]?.({ ok: false, status: 500 } as Response);
      await waitFor(() => {
        expect(resolvers).toHaveLength(2);
      });
      resolvers[1]?.(todoResponse(false));
      await waitFor(() => {
        expect(resolvers).toHaveLength(3);
      });
      expect(getCheckbox()).toBeChecked();
      resolvers[2]?.(todoResponse(true));

      await waitFor(() => {
        expect(screen.getByText('ToDoの更新に失敗しました。')).toBeInTheDocument();
      });
      expect(getCheckbox()).toBeChecked();
      expect(putBodies(fetchMock)).toEqual([
        JSON.stringify({ isCompleted: true }),
        JSON.stringify({ isCompleted: false }),
        JSON.stringify({ isCompleted: true }),
      ]);
      consoleErrorSpy.mockRestore();
    });
  });

  describe('操作失敗時の通知', () => {
    const mockFetch = (fetchMock: jest.Mock) => {
      Object.defineProperty(globalThis, 'fetch', { writable: true, value: fetchMock });
      Object.defineProperty(window, 'fetch', { writable: true, value: fetchMock });
    };
    const listResponse = {
      ok: true,
      status: 200,
      json: async () => ({
        data: { todos: [{ todoId: 'api-todo-1', title: 'API ToDo 1', isCompleted: false }] },
      }),
    } as Response;
    let consoleErrorSpy: jest.SpyInstance;

    beforeEach(() => {
      consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      consoleErrorSpy.mockRestore();
    });

    it('完了切り替えが失敗したときは Snackbar で通知し、チェック状態を変えない', async () => {
      mockFetch(
        jest
          .fn()
          .mockResolvedValueOnce(listResponse)
          .mockResolvedValueOnce({ ok: false, status: 500 } as Response)
      );

      render(<TodoList listId="api-list" />);
      await waitFor(() => {
        expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('checkbox', { name: 'API ToDo 1の完了チェック' }));

      await waitFor(() => {
        expect(screen.getByText('ToDoの更新に失敗しました。')).toBeInTheDocument();
      });
      expect(screen.getByRole('checkbox', { name: 'API ToDo 1の完了チェック' })).not.toBeChecked();
      expect(consoleErrorSpy).toHaveBeenCalled();
    });

    it('編集が失敗したときは Snackbar で通知し、編集欄と入力を残す', async () => {
      mockFetch(
        jest
          .fn()
          .mockResolvedValueOnce(listResponse)
          .mockResolvedValueOnce({ ok: false, status: 500 } as Response)
      );

      render(<TodoList listId="api-list" />);
      await waitFor(() => {
        expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: '編集' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'タイトルを編集' }), {
        target: { value: '失敗する編集' },
      });
      fireEvent.click(screen.getByRole('button', { name: '保存' }));

      await waitFor(() => {
        expect(screen.getByText('ToDoの更新に失敗しました。')).toBeInTheDocument();
      });
      expect(screen.getByRole('textbox', { name: 'タイトルを編集' })).toHaveValue('失敗する編集');
      expect(consoleErrorSpy).toHaveBeenCalled();
    });

    it('ネットワークエラーで編集が失敗した場合も編集欄と入力を残す', async () => {
      mockFetch(
        jest.fn().mockResolvedValueOnce(listResponse).mockRejectedValueOnce(new Error('network'))
      );

      render(<TodoList listId="api-list" />);
      await waitFor(() => {
        expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: '編集' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'タイトルを編集' }), {
        target: { value: '通信失敗の編集' },
      });
      fireEvent.click(screen.getByRole('button', { name: '保存' }));

      await waitFor(() => {
        expect(screen.getByText('ToDoの更新に失敗しました。')).toBeInTheDocument();
      });
      expect(screen.getByRole('textbox', { name: 'タイトルを編集' })).toHaveValue('通信失敗の編集');
    });

    it('削除が失敗したときは Snackbar で通知し、ダイアログを閉じて ToDo を残す', async () => {
      mockFetch(
        jest
          .fn()
          .mockResolvedValueOnce(listResponse)
          .mockResolvedValueOnce({ ok: false, status: 500 } as Response)
      );

      render(<TodoList listId="api-list" />);
      await waitFor(() => {
        expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: '削除' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '削除' }));

      await waitFor(() => {
        expect(screen.getByText('ToDoの削除に失敗しました。')).toBeInTheDocument();
      });
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(screen.getByText('API ToDo 1')).toBeInTheDocument();
      expect(consoleErrorSpy).toHaveBeenCalled();
    });
  });

  describe('ToDo が 0 件のときの空状態', () => {
    const EMPTY_MESSAGE = 'ToDoはまだありません。';
    const mockFetch = (fetchMock: jest.Mock) => {
      Object.defineProperty(globalThis, 'fetch', { writable: true, value: fetchMock });
      Object.defineProperty(window, 'fetch', { writable: true, value: fetchMock });
    };

    it('取得が終わって 0 件だったときに案内を出す', async () => {
      mockFetch(
        jest.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: async () => ({ data: { todos: [] } }),
        } as Response)
      );

      render(<TodoList listId="api-list" />);

      expect(await screen.findByText(EMPTY_MESSAGE)).toBeInTheDocument();
    });

    it('読み込み中は出さない', () => {
      mockFetch(jest.fn().mockImplementation(() => new Promise<Response>(() => {})));

      render(<TodoList listId="api-list" />);

      expect(screen.queryByText(EMPTY_MESSAGE)).not.toBeInTheDocument();
    });

    it('取得に失敗したときは出さない', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      mockFetch(jest.fn().mockResolvedValue({ ok: false, status: 500 } as Response));

      render(<TodoList listId="api-list" />);

      expect(await screen.findByText('ToDo一覧の取得に失敗しました。')).toBeInTheDocument();
      expect(screen.queryByText(EMPTY_MESSAGE)).not.toBeInTheDocument();
      consoleErrorSpy.mockRestore();
    });

    it('ToDo があるときは出さない', async () => {
      mockFetch(
        jest.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: async () => ({
            data: { todos: [{ todoId: 'api-todo-1', title: 'API ToDo', isCompleted: false }] },
          }),
        } as Response)
      );

      render(<TodoList listId="api-list" />);

      await screen.findByText('API ToDo');
      expect(screen.queryByText(EMPTY_MESSAGE)).not.toBeInTheDocument();
    });

    it('ToDo を追加すると案内が消える', async () => {
      mockFetch(
        jest
          .fn()
          .mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({ data: { todos: [] } }),
          } as Response)
          .mockResolvedValueOnce({
            ok: true,
            status: 201,
            json: async () => ({
              data: { todoId: 'new-todo', title: '新しいToDo', isCompleted: false },
            }),
          } as Response)
      );
      render(<TodoList listId="api-list" />);
      await screen.findByText(EMPTY_MESSAGE);

      fireEvent.change(screen.getByRole('textbox'), { target: { value: '新しいToDo' } });
      fireEvent.click(screen.getByRole('button', { name: '追加' }));

      expect(await screen.findByText('新しいToDo')).toBeInTheDocument();
      expect(screen.queryByText(EMPTY_MESSAGE)).not.toBeInTheDocument();
    });
  });
});
