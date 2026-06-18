import { ConnectionTemplateList } from "@/app/(outerbase)/base-template";
import { CommonConnectionConfigTemplate } from "..";

const SINGLESTORE_CONNECTION_TEMPLATE: CommonConnectionConfigTemplate = [
  {
    columns: [
      {
        name: "url",
        label: "Data API URL",
        type: "text",
        required: true,
        placeholder: "https://svc-...singlestore.com",
      },
    ],
  },
  {
    columns: [
      {
        name: "username",
        label: "Username",
        type: "text",
        required: true,
        placeholder: "Database username",
      },
      {
        name: "password",
        label: "Password",
        type: "password",
        required: true,
        placeholder: "Database password",
      },
    ],
  },
  {
    columns: [
      {
        name: "database",
        label: "Database",
        type: "text",
        placeholder: "Database name",
      },
    ],
  },
];

export const SingleStoreConnectionTemplate: ConnectionTemplateList = {
  template: SINGLESTORE_CONNECTION_TEMPLATE,
  localFrom: (value) => ({
    name: value.name,
    url: value.url,
    username: value.username,
    password: value.password,
    database: value.database,
  }),
  localTo: (value) => ({
    name: value.name,
    url: value.url,
    username: value.username,
    password: value.password,
    database: value.database,
    driver: "singlestore",
  }),
  instruction: (
    <div className="text-muted-foreground flex flex-col gap-3 text-base">
      <p>
        Use the HTTP Data API endpoint for your SingleStore workspace, not the
        MySQL host. If you paste a SingleStore endpoint with a SQL client port,
        Studio will use the Data API host automatically. You can paste either
        the base URL or a full
        <code className="mx-1 rounded bg-secondary px-1">/api/v2/...</code>
        endpoint.
      </p>
      <p>
        This connection uses Basic authentication with your SingleStore
        username and password. Studio sends requests through its local
        SingleStore proxy, so browser CORS does not block the Data API call.
      </p>
    </div>
  ),
};
