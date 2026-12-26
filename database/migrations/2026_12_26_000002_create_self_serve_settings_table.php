<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('self_serve_settings', function (Blueprint $table): void {
            $table->increments('id');
            // 0 means unlimited, matching Pterodactyl's own resource limits.
            $table->unsignedInteger('default_max_servers')->default(2);
            $table->unsignedInteger('default_max_memory')->default(8192);
            $table->unsignedInteger('default_max_disk')->default(20480);
            $table->unsignedInteger('default_max_cpu')->default(400);
            $table->timestamps();
        });

        // The single settings row. The model also creates it on demand if it is missing.
        $now = now();
        DB::table('self_serve_settings')->insert([
            'id' => 1,
            'default_max_servers' => 2,
            'default_max_memory' => 8192,
            'default_max_disk' => 20480,
            'default_max_cpu' => 400,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('self_serve_settings');
    }
};
