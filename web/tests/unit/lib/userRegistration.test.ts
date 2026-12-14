import { ensureUserRegistered } from '@/lib/userRegistration';

const REGISTRATION_COMPLETED_KEY = 'share-together:user-registration-completed';

describe('ensureUserRegistered', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    window.sessionStorage.clear();
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'fetch', {
      writable: true,
      value: originalFetch,
    });
    jest.restoreAllMocks();
  });

  function mockFetch(fetchMock: jest.Mock): void {
    Object.defineProperty(globalThis, 'fetch', { writable: true, value: fetchMock });
  }

  it('登録に成功したら、セッションに登録済みの印を残す', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 } as Response);
    mockFetch(fetchMock);

    await ensureUserRegistered();

    expect(fetchMock).toHaveBeenCalledWith('/api/users', { method: 'POST' });
    expect(window.sessionStorage.getItem(REGISTRATION_COMPLETED_KEY)).toBe('true');
  });

  it('登録済みの印があれば、ユーザー登録 API を呼ばない', async () => {
    const fetchMock = jest.fn();
    mockFetch(fetchMock);
    window.sessionStorage.setItem(REGISTRATION_COMPLETED_KEY, 'true');

    await ensureUserRegistered();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('登録中に重ねて呼ばれても、ユーザー登録 API は 1 回だけ呼び、同じ完了を待つ', async () => {
    let completeRegistration: (response: Response) => void = () => {};
    const fetchMock = jest.fn(
      () =>
        new Promise<Response>((resolve) => {
          completeRegistration = resolve;
        })
    );
    mockFetch(fetchMock);

    const first = ensureUserRegistered();
    const second = ensureUserRegistered();
    completeRegistration({ ok: true, status: 200 } as Response);
    await Promise.all([first, second]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('登録に失敗しても reject せず、印を残さず、次の呼び出しでやり直す', async () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 } as Response)
      .mockResolvedValueOnce({ ok: true, status: 200 } as Response);
    mockFetch(fetchMock);

    await expect(ensureUserRegistered()).resolves.toBeUndefined();
    expect(window.sessionStorage.getItem(REGISTRATION_COMPLETED_KEY)).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalledWith('ユーザー登録 API の自動実行に失敗しました', {
      error: expect.any(Error),
    });

    await ensureUserRegistered();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(window.sessionStorage.getItem(REGISTRATION_COMPLETED_KEY)).toBe('true');
  });
});
