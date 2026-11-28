import os
from io import BytesIO

from django.core.management.base import BaseCommand
from django.contrib.auth.models import User
from PIL import Image, ImageDraw, ImageFont

from api.models import Product


class Command(BaseCommand):
    help = 'Seed a demo product catalog for the GreenishMart storefront.'

    def add_arguments(self, parser):
        parser.add_argument('--count', type=int, default=100)

    def _create_demo_image(self, category, index):
        relative_folder = os.path.join('products')
        absolute_folder = os.path.join('uploads', relative_folder)
        os.makedirs(absolute_folder, exist_ok=True)

        image = Image.new('RGB', (800, 800), color=(246, 247, 250))
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((30, 30, 770, 770), radius=28, fill=(255, 255, 255), outline=(240, 240, 240), width=2)
        draw.rectangle((80, 80, 720, 200), fill=(255, 122, 0, 180))
        draw.text((120, 120), category.upper(), fill=(255, 255, 255), font=ImageFont.load_default())
        draw.text((120, 300), f'ITEM {index}', fill=(30, 30, 30), font=ImageFont.load_default())
        draw.text((120, 420), 'GreenishMart', fill=(35, 58, 82), font=ImageFont.load_default())
        draw.text((120, 520), 'Premium Everyday Value', fill=(108, 117, 125), font=ImageFont.load_default())

        buffer = BytesIO()
        image.save(buffer, format='PNG')
        filename = f'demo_product_{index}.png'
        file_path = os.path.join(absolute_folder, filename)
        with open(file_path, 'wb') as fp:
            fp.write(buffer.getvalue())
        return os.path.join(relative_folder, filename).replace('\\', '/')

    def handle(self, *args, **options):
        target_count = max(1, options.get('count', 100))

        seller, _ = User.objects.get_or_create(
            username='demo_seller',
            defaults={
                'email': 'seller@greenishmart.com',
                'first_name': 'Demo',
                'last_name': 'Seller',
            },
        )

        if seller and not seller.has_usable_password():
            seller.set_password('demo12345')
            seller.save(update_fields=['password'])

        existing_count = Product.objects.count()
        if existing_count >= target_count:
            self.stdout.write(self.style.SUCCESS(f'Catalog already has {existing_count} products; no additional seeding needed.'))
            return

        categories = [
            'Electronics',
            'Mobile',
            'Computing',
            'Fashion',
            'Home & Living',
            'Health & Beauty',
            'Gaming',
            'Accessories',
            'Kitchen',
            'Sports',
        ]

        product_records = []
        for index in range(existing_count + 1, target_count + 1):
            category = categories[(index - 1) % len(categories)]
            price = 19 + ((index * 7) % 420)
            image_path = self._create_demo_image(category, index)
            product_records.append(
                Product(
                    seller=seller,
                    name=f'{category} Essential {index}',
                    price=price,
                    currency='USD',
                    location='Lagos, Nigeria',
                    category=category,
                    description=(
                        f'High-quality {category.lower()} item designed for everyday use and a premium storefront experience.'
                    ),
                    image=image_path,
                    likes=(index * 3) % 521,
                )
            )

        Product.objects.bulk_create(product_records)
        created_count = len(product_records)
        self.stdout.write(
            self.style.SUCCESS(
                f'Seeded {created_count} demo products. Catalog now contains {Product.objects.count()} items.'
            )
        )
