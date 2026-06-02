# backend/python-service/services/pipelines/shared_utils.py

from datetime import datetime


def standardize_date(date_str):
    if not date_str:
        return date_str

    date_str = str(date_str).strip()

    patterns = [
        "%d/%m/%Y",
        "%d-%m-%Y",
        "%d.%m.%Y",
        "%d/%m/%y",
        "%d-%m-%y",
        "%d.%m.%y",
        "%Y-%m-%d",
        "%Y/%m/%d"
    ]

    for fmt in patterns:
        try:
            dt = datetime.strptime(date_str, fmt)
            return dt.strftime("%d-%m-%Y")
        except:
            continue

    return date_str


def normalize_dates_in_dict(data_dict, keys):
    if not data_dict:
        return data_dict

    for k in keys:
        if k in data_dict and data_dict[k]:
            data_dict[k] = standardize_date(data_dict[k])

    return data_dict
