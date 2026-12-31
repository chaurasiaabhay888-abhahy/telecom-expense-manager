import os
import sqlite3
import pandas as pd
import streamlit as st

st.set_page_config(page_title="TEM · Telecom Expense & Income Manager", layout="wide")
st.title("Telecom Expense & Income Manager (TEM)")
st.caption("Python Data Science Dashboard · Anti-Fraud, Leakage Detection & ML Forecasting")

DB_PATH = os.path.join("python_backend", "data", "tem_python.sqlite")

if os.path.exists(DB_PATH):
    conn = sqlite3.connect(DB_PATH)
    df = pd.read_sql_query(
        "SELECT t.*, u.name AS employee, u.department FROM transactions t JOIN users u ON u.id = t.user_id",
        conn,
    )
    conn.close()
else:
    df = pd.DataFrame([
        {"id": 1, "employee": "Rahul Verma", "department": "Field Sales", "entry_type": "expense", "operator": "Jio", "amount": 719, "tx_date": "2026-12-05", "status": "approved", "is_duplicate": 0, "trust_score": 100},
        {"id": 2, "employee": "Priya Patel", "department": "Customer Support", "entry_type": "expense", "operator": "Airtel", "amount": 599, "tx_date": "2026-12-08", "status": "approved", "is_duplicate": 0, "trust_score": 98},
        {"id": 3, "employee": "Amit Kumar", "department": "Network Ops", "entry_type": "expense", "operator": "Jio", "amount": 1178, "tx_date": "2026-12-10", "status": "approved", "is_duplicate": 0, "trust_score": 100},
        {"id": 4, "employee": "Rahul Verma", "department": "Field Sales", "entry_type": "expense", "operator": "Jio", "amount": 719, "tx_date": "2026-12-16", "status": "flagged", "is_duplicate": 1, "trust_score": 35},
        {"id": 5, "employee": "Arun Sharma", "department": "Operations", "entry_type": "income", "operator": "Other", "amount": 4500, "tx_date": "2026-12-12", "status": "approved", "is_duplicate": 0, "trust_score": 100},
    ])

valid = df[(df["is_duplicate"] == 0) & (df["status"] != "rejected")]
expenses = valid[valid["entry_type"] == "expense"]
income = valid[valid["entry_type"] == "income"]
flagged = df[(df["is_duplicate"] == 1) | (df["status"] == "flagged")]

c1, c2, c3, c4 = st.columns(4)
c1.metric("Total Expenses", f"₹{expenses['amount'].sum():,.0f}")
c2.metric("Business Income", f"₹{income['amount'].sum():,.0f}")
c3.metric("Net Balance", f"₹{(income['amount'].sum() - expenses['amount'].sum()):,.0f}")
c4.metric("Duplicates Blocked", f"₹{flagged['amount'].sum():,.0f}")

st.subheader("Operator Spend Breakdown")
if not expenses.empty:
    op_df = expenses.groupby("operator", as_index=False)["amount"].sum()
    st.bar_chart(op_df.set_index("operator"))

st.subheader("Transactions & Trust Scores")
st.dataframe(df[["id", "employee", "department", "entry_type", "operator", "amount", "tx_date", "status", "trust_score"]], use_container_width=True)
