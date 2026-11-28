
import os
import sys
import django
from django.core.wsgi import get_wsgi_application

# Add the project directory to the sys.path
sys.path.append(os.getcwd())

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'backend.settings')

try:
    application = get_wsgi_application()
    print("WSGI application loaded successfully.")
except Exception as e:
    import traceback
    traceback.print_exc()
