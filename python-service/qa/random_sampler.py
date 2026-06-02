import pandas as pd
import sys
import json
import time
import os

file_path = sys.argv[1]
n = int(sys.argv[2])

df = pd.read_excel(file_path)
total = len(df)

import random
indices = random.sample(range(total), min(n, total))
sample_df = df.iloc[indices]

output_dir = "uploads/qa_outputs"
os.makedirs(output_dir, exist_ok=True)
output_file = f"sample_{int(time.time())}.xlsx"
output_path = os.path.join(output_dir, output_file)

sample_df.to_excel(output_path, index=False)

preview_df = sample_df.head(10).copy()

for col in preview_df.columns:
    if pd.api.types.is_datetime64_any_dtype(preview_df[col]):
        preview_df[col] = preview_df[col].astype(str)

# FIX NaN → None
preview_df = preview_df.astype(object).where(pd.notnull(preview_df), None)

preview = preview_df.to_dict(orient="records")

print(json.dumps({
    "preview": preview,
    "downloadPath": output_file
}))

