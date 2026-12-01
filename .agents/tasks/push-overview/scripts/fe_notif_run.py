src = open('../.agents/tasks/push-overview/scripts/fe_notif.py').read()
i = src.index("# ---- NotificationSettings.tsx")
head = src[:src.index("# ---- registry")]
body = src[i:].replace(
    'rep("import { getNotificationPreferences,", "import { getNotificationPreferences,") if False else None\n', '')
exec(head + body)
