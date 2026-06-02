def is_duplicate(new_rule, existing_rule):
    return (
        new_rule["model"] == existing_rule["model"]
        and new_rule["conditions"] == existing_rule["conditions"]
        and new_rule["then"] == existing_rule["then"]
    )


def merge_rules_strict(existing_rules, new_rules):
    """
    Strict merge:
    - Existing rules are NEVER modified
    - New rules are added ONLY if not duplicate
    - Returns (merged_rules, added_count)
    """
    print("[MERGE] Strict rule merge started")

    merged = list(existing_rules)
    added = 0

    for rule in new_rules:
        if not any(is_duplicate(rule, r) for r in existing_rules):
            merged.append(rule)
            added += 1

    print(f"[MERGE] New rules added: {added}")
    return merged, added
