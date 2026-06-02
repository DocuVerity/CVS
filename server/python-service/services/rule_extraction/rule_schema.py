# REQUIRED_RULE_KEYS = {
#     "rule_id",
#     "source_document",
#     "effective_from",
#     "effective_to",
#     "priority",
#     "model",
#     "variant_type",
#     "offer_type",
#     "conditions",
#     "then"
# }

# REQUIRED_CONDITION_KEYS = {"field", "operator", "value"}
# REQUIRED_THEN_KEYS = {
#     "payout_type",
#     "dan_support",
#     "corporate",
#     "loyalty",
#     "exchange",
#     "description"
# }

# def validate_rule_schema(rule: dict) -> bool:
#     if set(rule.keys()) != REQUIRED_RULE_KEYS:
#         return False

#     if not isinstance(rule["conditions"], list):
#         return False

#     for cond in rule["conditions"]:
#         if set(cond.keys()) != REQUIRED_CONDITION_KEYS:
#             return False

#     if set(rule["then"].keys()) != REQUIRED_THEN_KEYS:
#         return False

#     return True
