import os
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.management import call_command
from django.test import TestCase
from decimal import Decimal
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from .models import Product


class ProductCatalogSeedTest(TestCase):
    def test_seed_demo_products_creates_enough_catalog_items(self):
        Product.objects.all().delete()

        call_command('seed_demo_products', count=100)

        self.assertGreaterEqual(Product.objects.count(), 100)
        self.assertTrue(Product.objects.filter(category='Electronics').exists())
        self.assertTrue(Product.objects.filter(image__isnull=False).exists())
        self.assertTrue(all(os.path.isfile(product.image.path) for product in Product.objects.all()))


class EmailDeliveryFailureTest(TestCase):
    @patch('django.core.mail.EmailMultiAlternatives.send', return_value=0)
    def test_registration_reports_verification_email_failure(self, send_email):
        response = self.client.post('/api/register/', {
            'email': 'new-customer@example.com',
            'password': 'Gm!2026-StrongAccountPass9',
            'firstName': 'New',
            'lastName': 'Customer',
        }, format='json')

        self.assertEqual(response.status_code, 503)
        self.assertFalse(response.data['ok'])
        self.assertTrue(User.objects.filter(email='new-customer@example.com').exists())

    @patch('api.views.send_mail', return_value=0)
    def test_resend_reports_verification_email_failure(self, send_email):
        User.objects.create_user(
            username='existing-customer@example.com',
            email='existing-customer@example.com',
            password='Gm!2026-StrongAccountPass9',
        )

        response = self.client.post('/api/resend-verification/', {
            'email': 'existing-customer@example.com',
        }, format='json')

        self.assertEqual(response.status_code, 503)
        self.assertFalse(response.data['ok'])


class ShoppingStateSyncTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.first_user = User.objects.create_user(
            username='shopper-one', email='one@example.com', password='pass12345'
        )
        self.second_user = User.objects.create_user(
            username='shopper-two', email='two@example.com', password='pass12345'
        )
        self.product = Product.objects.create(
            seller=self.first_user,
            name='Test Product',
            price=Decimal('25.50'),
            currency='USD',
            location='Lagos',
            category='Test',
        )

    def test_state_is_saved_per_account_and_uses_catalog_price(self):
        first_token = str(AccessToken.for_user(self.first_user))
        second_token = str(AccessToken.for_user(self.second_user))
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {first_token}')
        response = self.client.put('/api/shopping-state/', {
            'wishlist': [{'id': str(self.product.id), 'name': 'Tampered name', 'priceUsd': 0}],
            'cart': [{'id': str(self.product.id), 'quantity': 2, 'priceUsd': 0}],
        }, format='json')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['data']['wishlist'][0]['name'], self.product.name)
        self.assertEqual(response.data['data']['cart'][0]['priceUsd'], 25.5)

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {second_token}')
        other_account = self.client.get('/api/shopping-state/')
        self.assertEqual(other_account.status_code, 200)
        self.assertEqual(other_account.data['data']['wishlist'], [])
        self.assertEqual(other_account.data['data']['cart'], [])

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {first_token}')
        saved_state = self.client.get('/api/shopping-state/')
        self.assertEqual(saved_state.data['data']['cart'][0]['quantity'], 2)
        self.assertEqual(saved_state.data['data']['cart'][0]['priceUsd'], 25.5)

    def test_state_requires_authentication(self):
        self.client.credentials()
        response = self.client.get('/api/shopping-state/')
        self.assertEqual(response.status_code, 401)
