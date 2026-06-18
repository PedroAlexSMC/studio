import { SingleStoreDataApiQueryable } from "./singlestore";

function mockResponse(body: unknown) {
  return Promise.resolve({
    ok: true,
    statusText: "OK",
    text: () => Promise.resolve(JSON.stringify(body)),
  } as Response);
}

describe("SingleStoreDataApiQueryable", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("runs result statements through query tuples and maps rows", async () => {
    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockImplementation(() =>
        mockResponse({
          results: [
            {
              columns: [
                { name: "id", dataType: "BIGINT", nullable: false },
                { name: "name", dataType: "VARCHAR", nullable: true },
              ],
              rows: [[1, "Ada"]],
            },
          ],
        })
      );

    const queryable = new SingleStoreDataApiQueryable(
      "https://svc.example.com/api/v2/query/tuples",
      { token: "abc123" },
      "app"
    );

    const result = await queryable.query("SELECT * FROM users");

    expect(fetchMock).toHaveBeenCalledWith(
      "/proxy/singlestore",
      expect.objectContaining({
        method: "POST",
        headers: {
          Authorization: "Bearer abc123",
          "Content-Type": "application/json",
          "x-singlestore-url":
            "https://svc.example.com/api/v2/query/tuples",
        },
        body: JSON.stringify({
          sql: "SELECT * FROM users",
          database: "app",
        }),
      })
    );
    expect(result.headers.map((header) => header.name)).toEqual(["id", "name"]);
    expect(result.rows).toEqual([{ id: 1, name: "Ada" }]);
    expect(result.stat.rowsRead).toBe(1);
  });

  test("normalizes a pasted SingleStore SQL endpoint to the Data API host", async () => {
    const fetchMock = jest.spyOn(global, "fetch").mockImplementation(() =>
      mockResponse({
        results: [{ columns: [], rows: [] }],
      })
    );

    const queryable = new SingleStoreDataApiQueryable(
      "svc-3482219c-a389-4079-b18b-d50662524e8a-shared-dml.aws-virginia-6.svc.singlestore.com:3333",
      { username: "demo", password: "secret" }
    );

    await queryable.query("SELECT 1");

    expect(fetchMock).toHaveBeenCalledWith(
      "/proxy/singlestore",
      expect.objectContaining({
        headers: expect.objectContaining({
          "x-singlestore-url":
            "https://svc-3482219c-a389-4079-b18b-d50662524e8a-shared-dml.aws-virginia-6.svc.singlestore.com/api/v2/query/tuples",
        }),
      })
    );
  });

  test("runs non-result statements through exec and maps stats", async () => {
    jest.spyOn(global, "fetch").mockImplementation(() =>
      mockResponse({
        lastInsertId: 7,
        rowsAffected: 3,
      })
    );

    const queryable = new SingleStoreDataApiQueryable(
      "https://svc.example.com",
      { token: "abc123" }
    );

    const result = await queryable.query("INSERT INTO users(name) VALUES('Ada')");

    expect(global.fetch).toHaveBeenCalledWith(
      "/proxy/singlestore",
      expect.objectContaining({
        headers: expect.objectContaining({
          "x-singlestore-url": "https://svc.example.com/api/v2/exec",
        }),
      })
    );
    expect(result.headers).toEqual([]);
    expect(result.rows).toEqual([]);
    expect(result.stat.rowsAffected).toBe(3);
    expect(result.lastInsertRowid).toBe(7);
  });

  test("uses basic auth when username is provided", async () => {
    jest.spyOn(global, "fetch").mockImplementation(() =>
      mockResponse({
        results: [{ columns: [], rows: [] }],
      })
    );

    const queryable = new SingleStoreDataApiQueryable(
      "https://svc.example.com",
      { username: "demo", password: "secret" }
    );

    await queryable.query("SELECT 1");

    expect(global.fetch).toHaveBeenCalledWith(
      "/proxy/singlestore",
      expect.objectContaining({
        headers: {
          Authorization: "Basic " + btoa("demo:secret"),
          "Content-Type": "application/json",
          "x-singlestore-url":
            "https://svc.example.com/api/v2/query/tuples",
        },
      })
    );
  });
});
