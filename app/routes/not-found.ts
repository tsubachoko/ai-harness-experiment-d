import { data } from "react-router";

export function loader() {
  throw data({ errors: [{ message: "指定されたページは存在しません" }] }, { status: 404 });
}
export const action = loader;

export default function NotFound() {
  return null;
}
