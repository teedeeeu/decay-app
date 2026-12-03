import type { LoaderFunctionArgs } from "react-router";
import { redirect, Form, useLoaderData } from "react-router";

import { login } from "../../shopify.server";

import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: Boolean(login) };
};

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>Decay – time-based discount codes</h1>
        <p className={styles.text}>
          One discount code whose value drops over time. Reward the customers who act fast.
        </p>
        {showForm && (
          <Form className={styles.form} method="post" action="/auth/login">
            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" />
              <span>e.g: my-shop-domain.myshopify.com</span>
            </label>
            <button className={styles.button} type="submit">
              Log in
            </button>
          </Form>
        )}
        <ul className={styles.list}>
          <li>
            <strong>Fixed schedule</strong>. One shared code that drops from 30% to 20% to 10% on the dates you choose.
          </li>
          <li>
            <strong>Per-customer countdown</strong>. Every signup gets a unique code whose value drops from the moment it was issued.
          </li>
          <li>
            <strong>Works with Klaviyo</strong>. The code appears in your signup form and is emailed by your own flow.
          </li>
        </ul>
      </div>
    </div>
  );
}
